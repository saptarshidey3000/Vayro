import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

// 1. Trigger Simulation Logic matching PostgreSQL function public.guard_member_role_changes()
function simulateGuardMemberRoleChanges(oldRow, newRow, configSetting) {
  // 1. Core foreign keys immutability
  if (newRow.user_id !== oldRow.user_id || newRow.room_id !== oldRow.room_id) {
    throw new Error("Unauthorized: user_id and room_id are strictly immutable.");
  }

  // 2. Guard role and is_host
  const isHostChanged = newRow.is_host !== oldRow.is_host;
  const isRoleChanged = newRow.role !== oldRow.role;

  if (isHostChanged || isRoleChanged) {
    const isTrusted = configSetting === "true";
    if (!isTrusted) {
      throw new Error(
        "Unauthorized: Convoy member roles and host leadership can only be modified via authorized convoy operations."
      );
    }
  }

  return newRow;
}

test("Database Security Trigger Logic (guard_member_role_changes)", async (t) => {
  const baseMember = {
    id: "mem-1",
    room_id: "room-1",
    user_id: "user-1",
    role: "member",
    is_host: false,
    readiness: "not_ready",
  };

  await t.test("rejects direct self-promotion to host without trusted context", () => {
    assert.throws(
      () =>
        simulateGuardMemberRoleChanges(
          baseMember,
          { ...baseMember, is_host: true },
          undefined // untrusted client context
        ),
      /Convoy member roles and host leadership can only be modified via authorized convoy operations/
    );
  });

  await t.test("rejects direct self-promotion to lead/tail without trusted context", () => {
    assert.throws(
      () =>
        simulateGuardMemberRoleChanges(
          baseMember,
          { ...baseMember, role: "lead" },
          undefined
        ),
      /Convoy member roles and host leadership can only be modified via authorized convoy operations/
    );
  });

  await t.test("permits role mutation when executing within trusted RPC context", () => {
    const updated = simulateGuardMemberRoleChanges(
      baseMember,
      { ...baseMember, role: "lead", is_host: true },
      "true" // trusted context set by update_member_role_atomic or leave_room_atomic
    );
    assert.equal(updated.role, "lead");
    assert.equal(updated.is_host, true);
  });

  await t.test("strictly rejects tampering with user_id or room_id even in trusted context", () => {
    assert.throws(
      () =>
        simulateGuardMemberRoleChanges(
          baseMember,
          { ...baseMember, user_id: "attacker-user-id" },
          "true"
        ),
      /user_id and room_id are strictly immutable/
    );
  });

  await t.test("permits updates to readiness and metadata without triggering role guard", () => {
    const updated = simulateGuardMemberRoleChanges(
      baseMember,
      { ...baseMember, readiness: "ready" },
      undefined // untrusted client context
    );
    assert.equal(updated.readiness, "ready");
    assert.equal(updated.role, "member");
    assert.equal(updated.is_host, false);
  });
});

test("Static SQL Migration Security Inspection", async (t) => {
  const migration3Path = path.resolve(
    process.cwd(),
    "supabase/migrations/20261129000003_repair_security_triggers.sql"
  );
  assert.ok(fs.existsSync(migration3Path), "Migration 3 file must exist");
  const migration3Sql = fs.readFileSync(migration3Path, "utf8");

  await t.test("migration 3 does NOT use flawed current_user IN ('authenticated', 'anon')", () => {
    // Strip SQL comments
    const codeOnly = migration3Sql.replace(/--.*$/gm, "");
    assert.ok(
      !codeOnly.includes("current_user IN ('authenticated', 'anon')"),
      "Migration 3 must not rely on current_user inside SECURITY DEFINER trigger"
    );
  });

  await t.test("migration 3 utilizes transaction-scoped vayro.trusted_context", () => {
    assert.ok(
      migration3Sql.includes("current_setting('vayro.trusted_context', true)"),
      "Must check vayro.trusted_context"
    );
    assert.ok(
      migration3Sql.includes("set_config('vayro.trusted_context', 'true', true)"),
      "Must activate trusted context with is_local=true in atomic RPCs"
    );
  });

  await t.test("migration 3 revokes direct UPDATE from client roles", () => {
    assert.ok(
      migration3Sql.includes("REVOKE UPDATE ON public.room_members FROM authenticated, anon;"),
      "Must revoke direct UPDATE on room_members"
    );
    assert.ok(
      migration3Sql.includes("REVOKE UPDATE ON public.rooms FROM authenticated, anon;"),
      "Must revoke direct UPDATE on rooms"
    );
  });

  await t.test("migration 3 drops permissive RLS update policy", () => {
    assert.ok(
      migration3Sql.includes("DROP POLICY IF EXISTS \"Users can update their own member record\""),
      "Must drop permissive update policy"
    );
  });
});
