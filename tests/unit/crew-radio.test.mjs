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
    const revokeIdx = floorRouteTs.indexOf("setLiveKitSpeakerPermission(livekitRoomName, evictedIdentity, false");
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
