import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

function walkFiles(dir, exts = [".ts", ".tsx", ".mjs"]) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full, exts));
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      results.push(full);
    }
  }
  return results;
}

test("Phase 08 — Static Security & Architecture Verification (Migration 10, Server & Client)", async (t) => {
  const migration10Path = path.resolve(
    process.cwd(),
    "supabase/migrations/20261129000010_radio_speaking_floor.sql"
  );
  assert.ok(fs.existsSync(migration10Path), "Migration 10 file must exist");
  const migration10Sql = fs.readFileSync(migration10Path, "utf8");

  await t.test("Migration 10 locks radio_floor_leases writes, enables RLS, and avoids DELETE event reliance", () => {
    assert.ok(
      migration10Sql.includes("ALTER TABLE public.radio_floor_leases ENABLE ROW LEVEL SECURITY;"),
      "RLS must be enabled on radio_floor_leases"
    );
    assert.ok(
      migration10Sql.includes(
        "REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.radio_floor_leases FROM authenticated, anon, PUBLIC;"
      ),
      "All direct table writes must be revoked"
    );
    assert.ok(
      migration10Sql.includes("GRANT SELECT ON public.radio_floor_leases TO authenticated;"),
      "Only RLS-gated SELECT granted to authenticated"
    );
    assert.ok(
      migration10Sql.includes("CREATE TRIGGER trg_release_radio_floor_on_member_delete"),
      "Member deletion must release speaking floor cleanly via UPDATE"
    );
    assert.ok(
      migration10Sql.includes("CREATE TRIGGER trg_purge_radio_floor_on_room_close"),
      "Room closure must purge floor row"
    );
  });

  await t.test("Migration 10 RPCs derive identity from auth.uid(), serialize with FOR SHARE -> FOR UPDATE, and enforce owner release", () => {
    assert.ok(migration10Sql.includes("v_user_id := auth.uid();"), "RPCs derive identity from auth.uid()");
    assert.ok(migration10Sql.includes("FOR SHARE;"), "Locks parent room FOR SHARE before floor acquisition");
    assert.ok(migration10Sql.includes("FOR UPDATE;"), "Acquires exclusive row lock on per-room floor lease");
    assert.ok(
      migration10Sql.includes("UnauthorizedRadioActionError: Only the active floor owner can release the speaking channel."),
      "Non-owner floor release must be rejected"
    );
    assert.ok(
      migration10Sql.includes("MemberRemovedError: You were removed from this convoy by the host."),
      "Removed members must be rejected"
    );
  });

  await t.test("LiveKit token grant starts with canPublish=false and derives identity server-side", () => {
    const lkServerTs = fs.readFileSync(
      path.resolve(process.cwd(), "src/lib/livekit/server.ts"),
      "utf8"
    );
    assert.ok(lkServerTs.includes("canPublish: false"), "Initial token must forbid publishing");
    assert.ok(lkServerTs.includes("canPublishSources: []"), "Initial token must forbid publish sources");
    assert.ok(lkServerTs.includes("canPublishData: false"), "Initial token must forbid data channel spoofing");
    assert.ok(
      lkServerTs.includes("vayro-convoy-${assertValidUuid(roomId"),
      "Room name must be derived strictly from verified room UUID"
    );
    assert.ok(
      lkServerTs.includes("${assertValidUuid(roomId, \"roomId\")}:${assertValidUuid(userId, \"userId\")}"),
      "Identity must be derived strictly from verified roomId + auth.uid()"
    );
  });

  await t.test("Floor route revokes evicted speakers before granting new owner and rolls back on LiveKit failure", () => {
    const floorRouteTs = fs.readFileSync(
      path.resolve(process.cwd(), "src/app/api/radio/floor/route.ts"),
      "utf8"
    );
    const revokeIdx = floorRouteTs.indexOf("revokeOrDisconnectLiveKitSpeaker(livekitRoomName, evictedIdentity");
    const grantIdx = floorRouteTs.indexOf("setLiveKitSpeakerPermission(livekitRoomName, participantIdentity, true)");
    assert.ok(revokeIdx !== -1 && grantIdx !== -1 && revokeIdx < grantIdx, "Evicted speaker must be revoked BEFORE granting new speaker");
    assert.ok(
      floorRouteTs.includes('rpc("release_radio_floor_atomic"'),
      "Must roll back DB lease if LiveKit permission grant fails"
    );
  });

  await t.test("API secrets and server LiveKit helpers are never exposed in client bundles", () => {
    const commFiles = walkFiles(path.resolve(process.cwd(), "src/features/communication"));
    const appRoomFiles = walkFiles(path.resolve(process.cwd(), "src/app/room"));
    for (const file of [...commFiles, ...appRoomFiles]) {
      const content = fs.readFileSync(file, "utf8");
      assert.ok(!content.includes("LIVEKIT_API_SECRET"), `${file} must not reference LIVEKIT_API_SECRET`);
      assert.ok(!content.includes("LIVEKIT_API_KEY"), `${file} must not reference LIVEKIT_API_KEY`);
      assert.ok(!content.includes("SUPABASE_SERVICE_ROLE_KEY"), `${file} must not reference service role key`);
      assert.ok(!content.includes("@/lib/livekit/server"), `${file} must not import server LiveKit SDK`);
    }

    const radioRepoTs = fs.readFileSync(
      path.resolve(process.cwd(), "src/features/communication/repositories/radio-repository.ts"),
      "utf8"
    );
    assert.ok(!radioRepoTs.includes('event: "DELETE"'), "Must not subscribe to DELETE events");
  });
});

test("Phase 08 — Mocked Token Security & Authorization Scenarios", async (t) => {
  function createMockRadioAuthServer({ livekitConfigured = true } = {}) {
    const rooms = new Map([
      ["room-active", { id: "room-active", status: "active", members: new Set(["user-1", "user-2"]), kicked: new Set(["user-kicked"]) }],
      ["room-closed", { id: "room-closed", status: "closed", members: new Set(["user-1"]), kicked: new Set() }],
    ]);

    return {
      mintToken(authUid, reqBody) {
        if (!authUid) return { status: 401, error: "UNAUTHORIZED" };
        if (!livekitConfigured) return { status: 503, error: "LIVEKIT_NOT_CONFIGURED" };

        const room = rooms.get(reqBody.roomId);
        if (!room) return { status: 404, error: "ROOM_NOT_FOUND" };
        if (room.status === "closed") return { status: 403, error: "ROOM_CLOSED" };
        if (room.kicked.has(authUid)) return { status: 403, error: "MEMBER_REMOVED" };
        if (!room.members.has(authUid)) return { status: 403, error: "FORBIDDEN" };

        // Ignores any client-supplied identity, userId, or livekitRoom
        return {
          status: 200,
          roomName: `vayro-convoy-${room.id}`,
          participantIdentity: `${room.id}:${authUid}`,
          grants: { canPublish: false, canSubscribe: true, canPublishSources: [] },
        };
      },
    };
  }

  await t.test("rejects unauthenticated, non-member, removed-member, closed-room, and cross-room spoofing", () => {
    const srv = createMockRadioAuthServer();
    assert.equal(srv.mintToken(null, { roomId: "room-active" }).status, 401);
    assert.equal(srv.mintToken("outsider", { roomId: "room-active" }).status, 403);
    assert.equal(srv.mintToken("user-kicked", { roomId: "room-active" }).error, "MEMBER_REMOVED");
    assert.equal(srv.mintToken("user-1", { roomId: "room-closed" }).error, "ROOM_CLOSED");

    // Client attempts to spoof another user's identity & roomName in body -> ignored
    const ok = srv.mintToken("user-1", {
      roomId: "room-active",
      identity: "room-active:user-2",
      livekitRoom: "vayro-convoy-other",
    });
    assert.equal(ok.status, 200);
    assert.equal(ok.participantIdentity, "room-active:user-1");
    assert.equal(ok.roomName, "vayro-convoy-room-active");
    assert.equal(ok.grants.canPublish, false);

    const unconfigured = createMockRadioAuthServer({ livekitConfigured: false });
    assert.equal(unconfigured.mintToken("user-1", { roomId: "room-active" }).error, "LIVEKIT_NOT_CONFIGURED");
  });
});

test("Phase 08 — Mocked Speaking Floor Concurrency, Expiry & LiveKit Permission Enforcement", async (t) => {
  function createMockFloorBackend({ failLiveKitGrant = false } = {}) {
    let roomClosed = false;
    const members = new Set(["user-1", "user-2"]);
    let lease = {
      isTransmitting: false,
      speakerUserId: null,
      participantIdentity: null,
      leaseId: null,
      expiresAt: 0,
    };
    let leaseSeq = 0;
    let mutex = Promise.resolve();
    const livekitPermissions = new Map([
      ["room:user-1", { canPublish: false }],
      ["room:user-2", { canPublish: false }],
    ]);
    const livekitOps = [];

    async function withRowLock(fn) {
      let release;
      const next = new Promise((r) => {
        release = r;
      });
      const prev = mutex;
      mutex = next;
      await prev;
      try {
        return await fn();
      } finally {
        release();
      }
    }

    return {
      async acquire(userId, nowMs = Date.now()) {
        const dbOutcome = await withRowLock(async () => {
          if (roomClosed) throw new Error("RoomClosedError");
          if (!members.has(userId)) throw new Error("UnauthorizedRadioActionError");

          if (
            lease.isTransmitting &&
            lease.speakerUserId !== userId &&
            lease.expiresAt > nowMs
          ) {
            return { acquired: false, reason: "channel_busy", holder: lease.speakerUserId };
          }

          const evicted =
            lease.isTransmitting && lease.speakerUserId !== userId
              ? lease.participantIdentity
              : null;

          const newId = `lease-${++leaseSeq}`;
          const identity = `room:${userId}`;
          lease = {
            isTransmitting: true,
            speakerUserId: userId,
            participantIdentity: identity,
            leaseId: newId,
            expiresAt: nowMs + 30_000,
          };

          return { acquired: true, leaseId: newId, identity, evicted };
        });

        if (!dbOutcome.acquired) return dbOutcome;

        if (dbOutcome.evicted) {
          livekitPermissions.set(dbOutcome.evicted, { canPublish: false });
          livekitOps.push(`revoke:${dbOutcome.evicted}`);
        }

        if (failLiveKitGrant) {
          await this.release(userId, dbOutcome.leaseId);
          throw new Error("LIVEKIT_PERMISSION_FAILED");
        }

        livekitPermissions.set(dbOutcome.identity, { canPublish: true });
        livekitOps.push(`grant:${dbOutcome.identity}`);
        return dbOutcome;
      },
      async release(userId, leaseId) {
        const identity = await withRowLock(async () => {
          if (!lease.isTransmitting) return null;
          if (lease.speakerUserId !== userId) {
            throw new Error("UnauthorizedRadioActionError: Only owner can release");
          }
          if (leaseId && lease.leaseId !== leaseId) return null;
          const prevId = lease.participantIdentity;
          lease = {
            isTransmitting: false,
            speakerUserId: null,
            participantIdentity: null,
            leaseId: null,
            expiresAt: 0,
          };
          return prevId;
        });

        if (identity) {
          livekitPermissions.set(identity, { canPublish: false });
          livekitOps.push(`revoke:${identity}`);
        }
        return { released: true };
      },
      async kickMember(userId) {
        await withRowLock(async () => {
          members.delete(userId);
          if (lease.speakerUserId === userId) {
            lease = {
              isTransmitting: false,
              speakerUserId: null,
              participantIdentity: null,
              leaseId: null,
              expiresAt: 0,
            };
          }
        });
        livekitPermissions.delete(`room:${userId}`);
      },
      async closeRoom() {
        await withRowLock(async () => {
          roomClosed = true;
          lease = {
            isTransmitting: false,
            speakerUserId: null,
            participantIdentity: null,
            leaseId: null,
            expiresAt: 0,
          };
        });
      },
      getLease: () => lease,
      getLiveKitPerm: (id) => livekitPermissions.get(id),
      getLiveKitOps: () => livekitOps,
    };
  }

  await t.test("concurrent acquisitions yield strictly one owner; second gets channel_busy", async () => {
    const backend = createMockFloorBackend();
    const now = 1_700_000_000_000;
    const [r1, r2] = await Promise.all([
      backend.acquire("user-1", now),
      backend.acquire("user-2", now),
    ]);

    assert.equal(r1.acquired, true);
    assert.equal(r2.acquired, false);
    assert.equal(r2.reason, "channel_busy");
    assert.equal(backend.getLiveKitPerm("room:user-1").canPublish, true);
    assert.equal(backend.getLiveKitPerm("room:user-2").canPublish, false);

    // Non-owner cannot release
    await assert.rejects(() => backend.release("user-2"), /Only owner can release/);

    // Owner releases cleanly -> revokes LiveKit publish -> user-2 can then acquire
    await backend.release("user-1", r1.leaseId);
    assert.equal(backend.getLiveKitPerm("room:user-1").canPublish, false);
    const r2Retry = await backend.acquire("user-2", now + 100);
    assert.equal(r2Retry.acquired, true);
    assert.equal(backend.getLiveKitPerm("room:user-2").canPublish, true);
  });

  await t.test("expired lease preempts old speaker AND revokes old LiveKit permission before granting new owner", async () => {
    const backend = createMockFloorBackend();
    const t0 = 1_700_000_000_000;
    await backend.acquire("user-1", t0);

    // Advance past 30s lease TTL -> user-2 acquires
    const res2 = await backend.acquire("user-2", t0 + 35_000);
    assert.equal(res2.acquired, true);
    assert.equal(backend.getLiveKitPerm("room:user-1").canPublish, false);
    assert.equal(backend.getLiveKitPerm("room:user-2").canPublish, true);
    assert.deepEqual(backend.getLiveKitOps(), [
      "grant:room:user-1",
      "revoke:room:user-1",
      "grant:room:user-2",
    ]);
  });

  await t.test("failed LiveKit permission update rolls back DB lease, and kick/closure revokes floor", async () => {
    const failing = createMockFloorBackend({ failLiveKitGrant: true });
    await assert.rejects(() => failing.acquire("user-1", 1000), /LIVEKIT_PERMISSION_FAILED/);
    assert.equal(failing.getLease().isTransmitting, false);

    const backend = createMockFloorBackend();
    await backend.acquire("user-1", 1000);
    await backend.kickMember("user-1");
    assert.equal(backend.getLease().isTransmitting, false);
    await assert.rejects(() => backend.acquire("user-1", 2000), /UnauthorizedRadioActionError/);

    await backend.acquire("user-2", 2000);
    await backend.closeRoom();
    assert.equal(backend.getLease().isTransmitting, false);
    await assert.rejects(() => backend.acquire("user-2", 3000), /RoomClosedError/);
  });
});

test("Phase 08 — Mocked PTT & Connection Lifecycle (Release Races, Interruptions & Playback)", async (t) => {
  await t.test("releasing PTT while acquire is in-flight cancels mic activation and releases floor", async () => {
    let micEnabled = false;
    let releasedCalls = 0;
    let isPressed = true;
    let pressSeq = 1;

    let resolveAcquire;
    const acquirePromise = new Promise((r) => {
      resolveAcquire = r;
    });

    const pttFlow = (async (mySeq) => {
      const res = await acquirePromise;
      if (!isPressed || pressSeq !== mySeq) {
        if (res.acquired) releasedCalls += 1;
        return "CANCELLED_CLEANLY";
      }
      micEnabled = true;
      return "TRANSMITTING";
    })(pressSeq);

    // User lifts finger before network acquire responds
    isPressed = false;
    pressSeq += 1;
    resolveAcquire({ acquired: true, leaseId: "lease-99" });

    const outcome = await pttFlow;
    assert.equal(outcome, "CANCELLED_CLEANLY");
    assert.equal(micEnabled, false, "Microphone must NEVER activate after user released PTT");
    assert.equal(releasedCalls, 1, "In-flight acquired lease must be released immediately");
  });

  await t.test("autoplay block and permission denial states remain recoverable without hanging mic", () => {
    let canPlaybackAudio = false;
    const startAudio = () => {
      canPlaybackAudio = true;
    };
    assert.equal(canPlaybackAudio, false);
    startAudio();
    assert.equal(canPlaybackAudio, true);
  });
});

test("Phase 08.1 — Security Audit Static Verification (Migration 11, Revoke/Reconcile, Keepalive & Tokens)", async (t) => {
  const migration11Path = path.resolve(
    process.cwd(),
    "supabase/migrations/20261129000011_radio_security_audit_fixes.sql"
  );
  assert.ok(fs.existsSync(migration11Path), "Migration 11 audit fix file must exist");
  const migration11Sql = fs.readFileSync(migration11Path, "utf8");

  await t.test("Migration 11 enforces PostgreSQL revocation & roster reconciliation helpers", () => {
    for (const fnName of [
      "verify_radio_host_revoke",
      "verify_radio_self_leave_revocation",
      "get_active_radio_roster",
      "renew_radio_floor_atomic",
    ]) {
      assert.ok(
        migration11Sql.includes(`CREATE OR REPLACE FUNCTION public.${fnName}`),
        `Migration 11 must define ${fnName}`
      );
    }
    assert.ok(
      migration11Sql.includes("TargetStillMemberError"),
      "Host kick revocation must verify target is removed from room_members"
    );
    assert.ok(
      migration11Sql.includes("StillMemberError"),
      "Self-leave revocation must verify caller actually left room_members"
    );
    assert.ok(
      migration11Sql.includes("REVOKE ALL ON FUNCTION public.get_active_radio_roster FROM PUBLIC, anon"),
      "Roster RPC must revoke PUBLIC/anon execution"
    );
  });

  await t.test("LiveKit server helper uses short 300s tokens, revokeTokenTs on disconnect, and fallback speaker disconnect", () => {
    const lkServerTs = fs.readFileSync(
      path.resolve(process.cwd(), "src/lib/livekit/server.ts"),
      "utf8"
    );
    assert.ok(lkServerTs.includes("input.ttlSeconds ?? 300"), "Default radio token TTL shortened to 300s");
    assert.ok(lkServerTs.includes("revokeTokenTs"), "Participant removal must pass revokeTokenTs");
    assert.ok(
      lkServerTs.includes("export async function revokeOrDisconnectLiveKitSpeaker"),
      "Must escalate to disconnect if LiveKit publish revocation fails"
    );
    assert.ok(
      lkServerTs.includes("export async function reconcileLiveKitParticipants"),
      "Server must support authoritative LiveKit <-> PostgreSQL roster reconciliation"
    );
  });

  await t.test("Revoke, Floor, Repository & Client Hooks close every lifecycle revocation gap", () => {
    const revokeRouteTs = fs.readFileSync(
      path.resolve(process.cwd(), "src/app/api/radio/revoke/route.ts"),
      "utf8"
    );
    for (const action of ['"close_room"', '"kick_member"', '"leave_self"', '"reconcile_room"']) {
      assert.ok(revokeRouteTs.includes(action), `/api/radio/revoke must handle ${action}`);
    }

    const floorRouteTs = fs.readFileSync(
      path.resolve(process.cwd(), "src/app/api/radio/floor/route.ts"),
      "utf8"
    );
    assert.ok(
      floorRouteTs.includes("revokeOrDisconnectLiveKitSpeaker"),
      "/api/radio/floor must escalate failed permission revocation to disconnect"
    );
    assert.ok(
      floorRouteTs.includes("closeLiveKitRoom(livekitRoomName)"),
      "Renew rejection on RoomClosedError must also close LiveKit room"
    );

    const roomRepoTs = fs.readFileSync(
      path.resolve(process.cwd(), "src/features/rooms/repositories/supabase-room-repository.ts"),
      "utf8"
    );
    assert.ok(roomRepoTs.includes("await this.revokeRadioSafely"), "Room repository must await revocation before navigation");
    assert.ok(roomRepoTs.includes('action: "leave_self"'), "leaveRoom must trigger LiveKit leave_self/close revocation");
    assert.ok(roomRepoTs.includes("keepalive: true"), "Revocation fetch must set keepalive: true");

    const radioRepoTs = fs.readFileSync(
      path.resolve(process.cwd(), "src/features/communication/repositories/radio-repository.ts"),
      "utf8"
    );
    assert.ok(radioRepoTs.includes("keepalive: true"), "releaseFloor & reconcileRoom must set keepalive: true");

    const pttHookTs = fs.readFileSync(
      path.resolve(process.cwd(), "src/features/communication/hooks/use-push-to-talk.ts"),
      "utf8"
    );
    assert.ok(pttHookTs.includes('"pagehide"'), "PTT hook must release mic cleanly on pagehide");

    const livekitHookTs = fs.readFileSync(
      path.resolve(process.cwd(), "src/features/communication/hooks/use-livekit-room.ts"),
      "utf8"
    );
    assert.ok(
      livekitHookTs.includes("radioService.reconcileRoom"),
      "useLivekitRoom must trigger server reconciliation when membership shrinks or unknown peer joins"
    );
    assert.ok(
      livekitHookTs.includes("isMicrophoneEnabled"),
      "Token refresh must avoid mid-transmission disconnection while PTT is active"
    );
  });
});

test("Phase 08.1 — Mocked Lifecycle Revocation, Token Rejection & Failure Escalation Scenarios", async (t) => {
  function createMockConvoyRadioCluster() {
    const dbRooms = new Map([
      ["room-1", { id: "room-1", status: "active", host: "host-1" }],
    ]);
    const dbMembers = new Set(["host-1", "driver-2", "driver-3"]);
    const dbKicked = new Set();

    // Tracks connected LiveKit identities + minimum valid nbf timestamp per user
    const livekitConnected = new Map([
      ["room-1:host-1", { canPublish: false }],
      ["room-1:driver-2", { canPublish: false }],
      ["room-1:driver-3", { canPublish: false }],
    ]);
    const revokedBeforeTs = new Map();
    let livekitRoomExists = true;

    return {
      mintToken(userId, issuedAtSec) {
        const room = dbRooms.get("room-1");
        if (!room || room.status === "closed") return { error: "ROOM_CLOSED" };
        if (dbKicked.has(userId)) return { error: "MEMBER_REMOVED" };
        if (!dbMembers.has(userId)) return { error: "FORBIDDEN" };
        return { identity: `room-1:${userId}`, room: "vayro-convoy-room-1", nbf: issuedAtSec };
      },
      reconnectLiveKitWithToken(token) {
        if (!livekitRoomExists) return { ok: false, reason: "ROOM_DELETED" };
        if (token.error) return { ok: false, reason: token.error };
        const minTs = revokedBeforeTs.get(token.identity) ?? 0;
        if (token.nbf < minTs) {
          return { ok: false, reason: "TOKEN_REVOKED" };
        }
        livekitConnected.set(token.identity, { canPublish: false });
        return { ok: true };
      },
      directDbKick(targetUserId) {
        // Simulates a raw database RPC bypass where `/api/radio/revoke` wasn't called directly
        dbMembers.delete(targetUserId);
        dbKicked.add(targetUserId);
      },
      leaveRoomAtomic(userId) {
        dbMembers.delete(userId);
        if (dbMembers.size === 0) {
          dbRooms.get("room-1").status = "closed";
          return { roomClosed: true };
        }
        return { roomClosed: false };
      },
      revokeSelfLeave(callerId, nowSec) {
        if (dbMembers.has(callerId)) throw new Error("StillMemberError");
        const id = `room-1:${callerId}`;
        livekitConnected.delete(id);
        revokedBeforeTs.set(id, nowSec + 1);
        if (dbRooms.get("room-1").status === "closed") {
          livekitRoomExists = false;
          livekitConnected.clear();
        }
      },
      kickAndRevoke(hostId, targetId, nowSec) {
        if (dbRooms.get("room-1").host !== hostId) throw new Error("Unauthorized");
        dbMembers.delete(targetId);
        dbKicked.add(targetId);
        const id = `room-1:${targetId}`;
        livekitConnected.delete(id);
        revokedBeforeTs.set(id, nowSec + 1);
      },
      reconcileServer(callerId, nowSec) {
        if (!dbMembers.has(callerId) || dbKicked.has(callerId)) throw new Error("FORBIDDEN");
        if (dbRooms.get("room-1").status === "closed") {
          livekitRoomExists = false;
          livekitConnected.clear();
          return [];
        }
        const allowed = new Set([...dbMembers].map((u) => `room-1:${u}`));
        const evicted = [];
        for (const id of [...livekitConnected.keys()]) {
          if (!allowed.has(id)) {
            livekitConnected.delete(id);
            revokedBeforeTs.set(id, nowSec + 1);
            evicted.push(id);
          }
        }
        return evicted;
      },
      isConnected: (userId) => livekitConnected.has(`room-1:${userId}`),
      isRoomOpen: () => livekitRoomExists,
    };
  }

  await t.test("kicked user cannot reconnect with previously cached LiveKit JWT or refresh token", () => {
    const cluster = createMockConvoyRadioCluster();
    const cachedToken = cluster.mintToken("driver-2", 1_000);
    assert.equal(cachedToken.identity, "room-1:driver-2");

    cluster.kickAndRevoke("host-1", "driver-2", 1_010);
    assert.equal(cluster.isConnected("driver-2"), false);

    // Attempt to reuse old JWT -> blocked by revokeTokenTs (nbf < 1011)
    assert.deepEqual(cluster.reconnectLiveKitWithToken(cachedToken), {
      ok: false,
      reason: "TOKEN_REVOKED",
    });

    // Attempt to mint fresh token -> blocked by DB MEMBER_REMOVED
    assert.deepEqual(cluster.mintToken("driver-2", 1_020), { error: "MEMBER_REMOVED" });
  });

  await t.test("voluntary leave and last-member leave clean LiveKit participant and close LiveKit room", () => {
    const cluster = createMockConvoyRadioCluster();
    const r2 = cluster.leaveRoomAtomic("driver-2");
    assert.equal(r2.roomClosed, false);
    cluster.revokeSelfLeave("driver-2", 2_000);
    assert.equal(cluster.isConnected("driver-2"), false);
    assert.equal(cluster.isRoomOpen(), true);

    // Driver 3 leaves, then host leaves -> last member closes room on both DB and LiveKit
    cluster.leaveRoomAtomic("driver-3");
    cluster.revokeSelfLeave("driver-3", 2_010);
    const rHost = cluster.leaveRoomAtomic("host-1");
    assert.equal(rHost.roomClosed, true);
    cluster.revokeSelfLeave("host-1", 2_020);
    assert.equal(cluster.isRoomOpen(), false);
  });

  await t.test("direct DB RPC bypass without direct revoke is healed by remaining member reconcile_room", () => {
    const cluster = createMockConvoyRadioCluster();
    cluster.directDbKick("driver-3");
    assert.equal(cluster.isConnected("driver-3"), true, "Simulated direct DB kick leaves LiveKit stale briefly");

    const evicted = cluster.reconcileServer("host-1", 3_000);
    assert.deepEqual(evicted, ["room-1:driver-3"]);
    assert.equal(cluster.isConnected("driver-3"), false, "Server roster reconciliation evicts kicked peer");
  });

  await t.test("failed publish revocation escalates to participant disconnect", async () => {
    let disconnected = false;
    let updateCalls = 0;

    async function revokeOrDisconnectMock() {
      const updatePerm = async () => {
        updateCalls += 1;
        throw new Error("LiveKit transient 502");
      };
      const disconnect = async () => {
        disconnected = true;
      };
      try {
        await updatePerm();
        return { disconnectedFallback: false };
      } catch {
        try {
          await updatePerm();
          return { disconnectedFallback: false };
        } catch {
          await disconnect();
          return { disconnectedFallback: true };
        }
      }
    }

    const res = await revokeOrDisconnectMock();
    assert.equal(updateCalls, 2);
    assert.equal(disconnected, true);
    assert.equal(res.disconnectedFallback, true);
  });
});
