import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const VALID_ROOM_EVENT_TYPES = new Set([
  "room_created",
  "room_updated",
  "member_joined",
  "member_left",
  "member_readiness_changed",
  "member_role_changed",
  "host_changed",
  "room_closed",
]);

/**
 * Matches src/features/rooms/realtime/event-parser.ts (Phase 06.1).
 * Only accepts RLS-protected `UPDATE` events on `public.rooms`.
 */
function parseRealtimePayload(payload, expectedRoomId) {
  if (!payload || payload.table !== "rooms" || payload.eventType !== "UPDATE") {
    return null;
  }

  const { new: newRow, old: oldRow } = payload;
  if (!newRow) {
    return null;
  }

  const rowId = newRow.id || oldRow?.id;
  if (!rowId) {
    return null;
  }

  if (expectedRoomId && rowId !== expectedRoomId) {
    return null;
  }

  const now = Date.now();
  const syncVersion =
    typeof newRow.sync_version === "number" && Number.isFinite(newRow.sync_version)
      ? newRow.sync_version
      : undefined;

  if (newRow.status === "closed") {
    return {
      type: "room_closed",
      roomId: rowId,
      syncVersion,
      timestamp: now,
    };
  }

  const rawEventType = newRow.last_event_type;
  if (typeof rawEventType === "string" && VALID_ROOM_EVENT_TYPES.has(rawEventType)) {
    return {
      type: rawEventType,
      roomId: rowId,
      syncVersion,
      timestamp: now,
    };
  }

  if (oldRow && newRow.host_user_id !== oldRow.host_user_id) {
    return {
      type: "host_changed",
      roomId: rowId,
      syncVersion,
      timestamp: now,
    };
  }

  return {
    type: "room_updated",
    roomId: rowId,
    syncVersion,
    timestamp: now,
  };
}

/**
 * Simulates Supabase RLS evaluation on public.rooms UPDATE events:
 * "Members can view their room" -> id IN (SELECT room_id FROM room_members WHERE user_id = auth.uid())
 */
function simulateRealtimeRlsDelivery(subscriberUserId, targetRoomId, currentMemberships) {
  if (!subscriberUserId) return false;
  return currentMemberships.some(
    (m) => m.room_id === targetRoomId && m.user_id === subscriberUserId
  );
}

/**
 * Simulates useRoom removal & auto-rejoin protection.
 */
function simulateReconcileAccessCheck({
  wasMember,
  isLeaving,
  fetchedRoom,
  fetchedMembers,
  activeGuestId,
}) {
  if (!fetchedRoom) {
    return { isRemoved: false, canSubscribeRealtime: false, canAutoJoin: false };
  }

  const isCurrentlyMember = Boolean(
    activeGuestId &&
      fetchedMembers.some(
        (m) => m.guestId === activeGuestId || m.displayName === activeGuestId
      )
  );

  if (wasMember && !isLeaving && fetchedRoom.status !== "closed" && !isCurrentlyMember) {
    return {
      isRemoved: true,
      canSubscribeRealtime: false,
      canAutoJoin: false,
    };
  }

  return {
    isRemoved: false,
    canSubscribeRealtime:
      Boolean(fetchedRoom.id) &&
      isCurrentlyMember &&
      fetchedRoom.status !== "closed",
    canAutoJoin: !wasMember && fetchedRoom.status === "active" && !isCurrentlyMember,
  };
}

test("Realtime Event Parser Unit Tests (Phase 06.1 Hardened Model)", async (t) => {
  const targetRoomId = "room-uuid-123";

  await t.test("rejects DELETE events and room_members payloads completely", () => {
    const memberDeletePayload = {
      table: "room_members",
      eventType: "DELETE",
      old: {
        id: "mem-uuid-2",
        room_id: targetRoomId,
        guest_id: "Goose",
      },
    };
    const memberInsertPayload = {
      table: "room_members",
      eventType: "INSERT",
      new: { id: "mem-1", room_id: targetRoomId, guest_id: "Maverick" },
    };
    const roomDeletePayload = {
      table: "rooms",
      eventType: "DELETE",
      old: { id: targetRoomId },
    };

    assert.equal(parseRealtimePayload(memberDeletePayload, targetRoomId), null);
    assert.equal(parseRealtimePayload(memberInsertPayload, targetRoomId), null);
    assert.equal(parseRealtimePayload(roomDeletePayload, targetRoomId), null);
  });

  await t.test("Scenario 1: parses member_joined from authorized rooms UPDATE", () => {
    const event = parseRealtimePayload(
      {
        table: "rooms",
        eventType: "UPDATE",
        old: { id: targetRoomId },
        new: {
          id: targetRoomId,
          status: "active",
          sync_version: 2,
          last_event_type: "member_joined",
        },
      },
      targetRoomId
    );
    assert.ok(event);
    assert.equal(event.type, "member_joined");
    assert.equal(event.syncVersion, 2);
    assert.equal(event.roomId, targetRoomId);
  });

  await t.test("Scenario 2 & 3: parses member_left (leave or host kick) from rooms UPDATE", () => {
    const event = parseRealtimePayload(
      {
        table: "rooms",
        eventType: "UPDATE",
        old: { id: targetRoomId },
        new: {
          id: targetRoomId,
          status: "active",
          sync_version: 3,
          last_event_type: "member_left",
        },
      },
      targetRoomId
    );
    assert.ok(event);
    assert.equal(event.type, "member_left");
    assert.equal(event.syncVersion, 3);
  });

  await t.test("Scenario 4: parses member_readiness_changed from rooms UPDATE", () => {
    const event = parseRealtimePayload(
      {
        table: "rooms",
        eventType: "UPDATE",
        old: { id: targetRoomId },
        new: {
          id: targetRoomId,
          status: "active",
          sync_version: 4,
          last_event_type: "member_readiness_changed",
        },
      },
      targetRoomId
    );
    assert.ok(event);
    assert.equal(event.type, "member_readiness_changed");
  });

  await t.test("Scenario 5: parses member_role_changed from rooms UPDATE", () => {
    const event = parseRealtimePayload(
      {
        table: "rooms",
        eventType: "UPDATE",
        old: { id: targetRoomId },
        new: {
          id: targetRoomId,
          status: "active",
          sync_version: 5,
          last_event_type: "member_role_changed",
        },
      },
      targetRoomId
    );
    assert.ok(event);
    assert.equal(event.type, "member_role_changed");
  });

  await t.test("Scenario 6: parses host_changed via last_event_type and host_user_id fallback", () => {
    const viaType = parseRealtimePayload(
      {
        table: "rooms",
        eventType: "UPDATE",
        old: { id: targetRoomId },
        new: {
          id: targetRoomId,
          status: "active",
          sync_version: 6,
          last_event_type: "host_changed",
        },
      },
      targetRoomId
    );
    assert.equal(viaType?.type, "host_changed");

    const viaFallback = parseRealtimePayload(
      {
        table: "rooms",
        eventType: "UPDATE",
        old: { id: targetRoomId, host_user_id: "user-old" },
        new: {
          id: targetRoomId,
          status: "active",
          host_user_id: "user-new",
        },
      },
      targetRoomId
    );
    assert.equal(viaFallback?.type, "host_changed");
  });

  await t.test("Scenario 7: parses room_closed when status becomes closed", () => {
    const event = parseRealtimePayload(
      {
        table: "rooms",
        eventType: "UPDATE",
        old: { id: targetRoomId },
        new: {
          id: targetRoomId,
          status: "closed",
          sync_version: 7,
          last_event_type: "room_closed",
        },
      },
      targetRoomId
    );
    assert.ok(event);
    assert.equal(event.type, "room_closed");
  });

  await t.test("Scenario 9: enforces cross-room isolation by discarding foreign room events", () => {
    const foreignPayload = {
      table: "rooms",
      eventType: "UPDATE",
      new: {
        id: "other-foreign-room-999",
        status: "active",
        last_event_type: "member_joined",
      },
    };
    assert.equal(parseRealtimePayload(foreignPayload, targetRoomId), null);
  });

  await t.test("sanitizes unknown/untrusted last_event_type values cleanly", () => {
    const event = parseRealtimePayload(
      {
        table: "rooms",
        eventType: "UPDATE",
        new: {
          id: targetRoomId,
          status: "active",
          last_event_type: "malicious_client_injected_type",
        },
      },
      targetRoomId
    );
    assert.equal(event?.type, "room_updated");
  });
});

test("Mocked Realtime RLS Authorization, Stale Event, & Removal Recovery Tests", async (t) => {
  await t.test("Scenarios 3, 8, 9: RLS blocks non-members, Room B members, and removed members", () => {
    const membershipsAfterKick = [
      { room_id: "room-A", user_id: "host-user" },
      { room_id: "room-A", user_id: "member-B" },
      { room_id: "room-B", user_id: "member-room-B-only" },
    ];

    // Remaining members of Room A receive Room A's rooms UPDATE
    assert.equal(simulateRealtimeRlsDelivery("host-user", "room-A", membershipsAfterKick), true);
    assert.equal(simulateRealtimeRlsDelivery("member-B", "room-A", membershipsAfterKick), true);

    // Scenario 3: Removed Member A was deleted from room_members in same tx -> blocked
    assert.equal(simulateRealtimeRlsDelivery("removed-member-A", "room-A", membershipsAfterKick), false);

    // Scenario 8: Non-member -> blocked
    assert.equal(simulateRealtimeRlsDelivery("uninvited-user", "room-A", membershipsAfterKick), false);
    assert.equal(simulateRealtimeRlsDelivery(null, "room-A", membershipsAfterKick), false);

    // Scenario 9: Member of Room B -> blocked from Room A updates
    assert.equal(simulateRealtimeRlsDelivery("member-room-B-only", "room-A", membershipsAfterKick), false);
  });

  await t.test("Scenario 10: removed member loses access, tears down subscription, and cannot auto-rejoin", () => {
    const state = simulateReconcileAccessCheck({
      wasMember: true,
      isLeaving: false,
      fetchedRoom: { id: "room-A", status: "active" },
      fetchedMembers: [], // RLS blocks SELECT on room_members for removed user
      activeGuestId: "DriverA",
    });

    assert.equal(state.isRemoved, true);
    assert.equal(state.canSubscribeRealtime, false, "Subscription must be torn down");
    assert.equal(state.canAutoJoin, false, "Auto-rejoin must be blocked after removal");
  });

  await t.test("closed room transitions cleanly without triggering removed state", () => {
    const state = simulateReconcileAccessCheck({
      wasMember: true,
      isLeaving: false,
      fetchedRoom: { id: "room-A", status: "closed" },
      fetchedMembers: [{ guestId: "DriverA", displayName: "DriverA" }],
      activeGuestId: "DriverA",
    });

    assert.equal(state.isRemoved, false);
    assert.equal(state.canSubscribeRealtime, false, "Closed room must unsubscribe realtime");
    assert.equal(state.canAutoJoin, false);
  });

  await t.test("ignores stale out-of-order syncVersion payloads", () => {
    let lastSyncVersion = 0;
    const processed = [];

    function processWithVersionGuard(event) {
      if (typeof event.syncVersion === "number") {
        if (lastSyncVersion > 0 && event.syncVersion < lastSyncVersion) {
          return false;
        }
        lastSyncVersion = event.syncVersion;
      }
      processed.push(event);
      return true;
    }

    assert.equal(processWithVersionGuard({ type: "member_joined", syncVersion: 5 }), true);
    assert.equal(processWithVersionGuard({ type: "member_readiness_changed", syncVersion: 3 }), false);
    assert.equal(processWithVersionGuard({ type: "host_changed", syncVersion: 6 }), true);
    assert.equal(processed.length, 2);
    assert.equal(lastSyncVersion, 6);
  });

  await t.test("debounces burst events into a single reconciliation call", async () => {
    let callCount = 0;
    let timer = null;

    function triggerDebouncedReconcile() {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        callCount++;
      }, 50);
    }

    triggerDebouncedReconcile();
    triggerDebouncedReconcile();
    triggerDebouncedReconcile();
    triggerDebouncedReconcile();
    triggerDebouncedReconcile();

    await new Promise((resolve) => setTimeout(resolve, 80));
    assert.equal(callCount, 1);
  });
});

test("Static Source & Migration 6 Security Inspection (Phase 06.1)", async (t) => {
  const managerPath = path.resolve(
    process.cwd(),
    "src/features/rooms/realtime/room-channel-manager.ts"
  );
  const managerTs = fs.readFileSync(managerPath, "utf8");

  await t.test("room-channel-manager.ts subscribes ONLY to rooms UPDATE events", () => {
    assert.ok(managerTs.includes('table: "rooms"'), "Must subscribe to rooms");
    assert.ok(managerTs.includes('event: "UPDATE"'), "Must subscribe only to UPDATE events");
    assert.ok(managerTs.includes("filter: `id=eq.${roomId}`"), "Must filter by room id");
    assert.ok(!managerTs.includes('table: "room_members"'), "Must NOT subscribe to room_members");
    assert.ok(!managerTs.includes('event: "*"'), "Must NOT subscribe to wildcard * events");
    assert.ok(!managerTs.includes('event: "DELETE"'), "Must NOT subscribe to DELETE events");
  });

  const parserPath = path.resolve(
    process.cwd(),
    "src/features/rooms/realtime/event-parser.ts"
  );
  const parserTs = fs.readFileSync(parserPath, "utf8");

  await t.test("event-parser.ts strictly rejects non-rooms or non-UPDATE events", () => {
    assert.ok(
      parserTs.includes('payload.table !== "rooms" || payload.eventType !== "UPDATE"'),
      "Parser must strictly require table === rooms and eventType === UPDATE"
    );
  });

  const migration6Path = path.resolve(
    process.cwd(),
    "supabase/migrations/20261129000006_realtime_security_hardening.sql"
  );
  assert.ok(fs.existsSync(migration6Path), "Migration 6 file must exist");
  const migration6Sql = fs.readFileSync(migration6Path, "utf8");

  await t.test("migration 6 drops room_members from supabase_realtime and restores REPLICA IDENTITY DEFAULT", () => {
    assert.ok(
      migration6Sql.includes("ALTER PUBLICATION supabase_realtime DROP TABLE public.room_members;"),
      "Must remove room_members from supabase_realtime publication"
    );
    assert.ok(
      migration6Sql.includes("ALTER TABLE public.room_members REPLICA IDENTITY DEFAULT;"),
      "Must restore REPLICA IDENTITY DEFAULT on room_members"
    );
    assert.ok(
      migration6Sql.includes("ALTER TABLE public.rooms REPLICA IDENTITY DEFAULT;"),
      "Must restore REPLICA IDENTITY DEFAULT on rooms"
    );
  });

  await t.test("migration 6 adds atomic DB triggers and revokes client execute on trigger functions", () => {
    assert.ok(
      migration6Sql.includes("CREATE TRIGGER trg_prepare_room_sync_update"),
      "Must create room BEFORE UPDATE sync trigger"
    );
    assert.ok(
      migration6Sql.includes("CREATE TRIGGER trg_notify_room_membership_change"),
      "Must create room_members AFTER INSERT/UPDATE/DELETE notification trigger"
    );
    assert.ok(
      migration6Sql.includes("REVOKE ALL ON FUNCTION public.prepare_room_sync_update FROM PUBLIC, anon, authenticated;"),
      "Must restrict prepare_room_sync_update execution"
    );
    assert.ok(
      migration6Sql.includes("REVOKE ALL ON FUNCTION public.notify_room_membership_change FROM PUBLIC, anon, authenticated;"),
      "Must restrict notify_room_membership_change execution"
    );
  });
});
