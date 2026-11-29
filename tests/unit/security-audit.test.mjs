import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

/**
 * Simulates PostgreSQL trigger function public.guard_member_role_changes()
 * matching Migration 000004 (Phase 05.3).
 *
 * @param {object} oldRow Existing row in room_members
 * @param {object} newRow Proposed new row
 * @param {string} currentUser PostgreSQL current_user ('authenticated', 'anon', 'postgres')
 * @param {string} configSetting Transaction-scoped config ('vayro.trusted_context')
 */
function simulateGuardMemberRoleChangesV4(oldRow, newRow, currentUser, configSetting) {
  // 1. Core foreign keys immutability across all updates
  if (newRow.user_id !== oldRow.user_id || newRow.room_id !== oldRow.room_id) {
    throw new Error("Unauthorized: user_id and room_id are strictly immutable.");
  }

  // 2. Guard role and is_host
  const isHostChanged = newRow.is_host !== oldRow.is_host;
  const isRoleChanged = newRow.role !== oldRow.role;

  if (isHostChanged || isRoleChanged) {
    // Defense Check A: Direct client caller verification
    if (currentUser === "authenticated" || currentUser === "anon") {
      throw new Error(
        "Unauthorized: Convoy member roles and host leadership cannot be modified directly by client roles."
      );
    }

    // Defense Check B: Transaction-scoped trusted context verification
    const isTrusted = configSetting === "true";
    if (!isTrusted) {
      throw new Error(
        "Unauthorized: Convoy member roles and host leadership can only be modified via authorized convoy operations."
      );
    }
  }

  return newRow;
}

test("Phase 05.3 Dual-Guard Trigger Logic (guard_member_role_changes)", async (t) => {
  const baseMember = {
    id: "mem-1",
    room_id: "room-1",
    user_id: "user-1",
    role: "member",
    is_host: false,
    readiness: "not_ready",
  };

  await t.test("rejects direct self-promotion to host by authenticated user without trusted context", () => {
    assert.throws(
      () =>
        simulateGuardMemberRoleChangesV4(
          baseMember,
          { ...baseMember, is_host: true },
          "authenticated",
          undefined
        ),
      /Convoy member roles and host leadership cannot be modified directly by client roles/
    );
  });

  await t.test("rejects role escalation EVEN IF attacker spoofs vayro.trusted_context as authenticated user", () => {
    // Even if an attacker somehow spoofed or inherited a pooled connection with trusted_context='true',
    // the invoker trigger catches current_user === 'authenticated' and halts execution immediately.
    assert.throws(
      () =>
        simulateGuardMemberRoleChangesV4(
          baseMember,
          { ...baseMember, role: "lead", is_host: true },
          "authenticated",
          "true" // spoofed context
        ),
      /Convoy member roles and host leadership cannot be modified directly by client roles/
    );
  });

  await t.test("rejects role escalation if called by anon role", () => {
    assert.throws(
      () =>
        simulateGuardMemberRoleChangesV4(
          baseMember,
          { ...baseMember, role: "tail" },
          "anon",
          undefined
        ),
      /Convoy member roles and host leadership cannot be modified directly by client roles/
    );
  });

  await t.test("permits role mutation when executing within internal postgres definer context with trusted flag", () => {
    const updated = simulateGuardMemberRoleChangesV4(
      baseMember,
      { ...baseMember, role: "lead", is_host: true },
      "postgres", // inside SECURITY DEFINER stored procedure
      "true" // set by update_member_role_atomic or leave_room_atomic
    );
    assert.equal(updated.role, "lead");
    assert.equal(updated.is_host, true);
  });

  await t.test("rejects role mutation in postgres definer context if trusted flag is missing", () => {
    // Prevents unintended role side-effects from arbitrary SECURITY DEFINER functions
    assert.throws(
      () =>
        simulateGuardMemberRoleChangesV4(
          baseMember,
          { ...baseMember, role: "lead" },
          "postgres",
          undefined // forgotten or unauthorized procedure
        ),
      /Convoy member roles and host leadership can only be modified via authorized convoy operations/
    );
  });

  await t.test("strictly rejects tampering with user_id even in trusted postgres context", () => {
    assert.throws(
      () =>
        simulateGuardMemberRoleChangesV4(
          baseMember,
          { ...baseMember, user_id: "attacker-user-id" },
          "postgres",
          "true"
        ),
      /user_id and room_id are strictly immutable/
    );
  });

  await t.test("strictly rejects tampering with room_id even in trusted postgres context", () => {
    assert.throws(
      () =>
        simulateGuardMemberRoleChangesV4(
          baseMember,
          { ...baseMember, room_id: "attacker-room-id" },
          "postgres",
          "true"
        ),
      /user_id and room_id are strictly immutable/
    );
  });

  await t.test("permits updates to readiness and metadata without triggering role guard", () => {
    const updated = simulateGuardMemberRoleChangesV4(
      baseMember,
      { ...baseMember, readiness: "ready" },
      "authenticated",
      undefined
    );
    assert.equal(updated.readiness, "ready");
    assert.equal(updated.role, "member");
    assert.equal(updated.is_host, false);
  });
});

test("Static SQL Migration Security Inspection (Phase 05.3)", async (t) => {
  const migration4Path = path.resolve(
    process.cwd(),
    "supabase/migrations/20261129000004_security_boundary_hardening.sql"
  );
  assert.ok(fs.existsSync(migration4Path), "Migration 4 file must exist");
  const migration4Sql = fs.readFileSync(migration4Path, "utf8");

  await t.test("migration 4 defines guard_member_role_changes as SECURITY INVOKER", () => {
    assert.ok(
      migration4Sql.includes("SECURITY INVOKER"),
      "Trigger function must be explicitly declared as SECURITY INVOKER"
    );
  });

  await t.test("migration 4 implements dual-check guard (current_user and trusted_context)", () => {
    assert.ok(
      migration4Sql.includes("IF current_user IN ('authenticated', 'anon')"),
      "Must check direct client caller role"
    );
    assert.ok(
      migration4Sql.includes("current_setting('vayro.trusted_context', true)"),
      "Must verify transaction-scoped trusted context"
    );
  });

  await t.test("migration 4 comprehensively revokes all write privileges from authenticated, anon, PUBLIC", () => {
    assert.ok(
      migration4Sql.includes(
        "REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.rooms FROM authenticated, anon, PUBLIC;"
      ),
      "Must revoke all write operations on rooms including from PUBLIC"
    );
    assert.ok(
      migration4Sql.includes(
        "REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.room_members FROM authenticated, anon, PUBLIC;"
      ),
      "Must revoke all write operations on room_members including from PUBLIC"
    );
  });

  await t.test("migration 4 drops all remaining obsolete client mutation RLS policies", () => {
    assert.ok(
      migration4Sql.includes("DROP POLICY IF EXISTS \"Host can update their room\" ON public.rooms;"),
      "Must drop obsolete host update policy"
    );
    assert.ok(
      migration4Sql.includes("DROP POLICY IF EXISTS \"Users can update their own member record\" ON public.room_members;"),
      "Must drop obsolete member update policy"
    );
    assert.ok(
      migration4Sql.includes("DROP POLICY IF EXISTS \"Users can delete own record or host can remove members\" ON public.room_members;"),
      "Must drop obsolete member delete policy"
    );
  });

  await t.test("migration 4 grants only SELECT to authenticated", () => {
    assert.ok(
      migration4Sql.includes("GRANT SELECT ON public.rooms TO authenticated;"),
      "Rooms table must be read-only for clients"
    );
    assert.ok(
      migration4Sql.includes("GRANT SELECT ON public.room_members TO authenticated;"),
      "Room members table must be read-only for clients"
    );
  });
});
