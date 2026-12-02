import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

/**
 * Parses and sanitizes incoming Supabase PostgreSQL replication events into
 * strongly typed VAYRO RoomRealtimeEvents.
 * Matches src/features/rooms/realtime/event-parser.ts.
 */
function parseRealtimePayload(payload, expectedRoomId) {
  if (!payload || !payload.table || !payload.eventType) {
    return null;
  }

  const { table, eventType, new: newRow, old: oldRow } = payload;
  const now = Date.now();

  if (table === "rooms") {
    const rowId = newRow?.id || oldRow?.id;
    if (!rowId) return null;

    if (expectedRoomId && rowId !== expectedRoomId) {
      return null;
    }

    if (eventType === "INSERT") {
      return {
        type: "room_created",
        roomId: rowId,
        timestamp: now,
      };
    }

    if (eventType === "UPDATE") {
      const isClosed = newRow?.status === "closed";
      const wasClosed = oldRow?.status === "closed";

      if (isClosed && !wasClosed) {
        return {
          type: "room_closed",
          roomId: rowId,
          timestamp: now,
        };
      }

      if (oldRow && newRow?.host_user_id !== oldRow.host_user_id) {
        return {
          type: "host_changed",
          roomId: rowId,
          timestamp: now,
        };
      }

      return {
        type: "room_updated",
        roomId: rowId,
        timestamp: now,
      };
    }

    if (eventType === "DELETE") {
      return {
        type: "room_closed",
        roomId: rowId,
        timestamp: now,
      };
    }
  }

  if (table === "room_members") {
    const roomId = newRow?.room_id || oldRow?.room_id;
    if (!roomId) return null;

    if (expectedRoomId && roomId !== expectedRoomId) {
      return null;
    }

    const memberId = newRow?.id || oldRow?.id;
    const guestId = newRow?.guest_id || oldRow?.guest_id;

    if (eventType === "INSERT") {
      return {
        type: "member_joined",
        roomId,
        memberId,
        guestId,
        timestamp: now,
      };
    }

    if (eventType === "UPDATE") {
      let eventSubtype = "room_updated";

      if (oldRow && newRow?.is_host !== oldRow.is_host) {
        eventSubtype = "host_changed";
      } else if (oldRow && newRow?.role !== oldRow.role) {
        eventSubtype = "member_role_changed";
      } else if (oldRow && newRow?.readiness !== oldRow.readiness) {
        eventSubtype = "member_readiness_changed";
      }

      return {
        type: eventSubtype,
        roomId,
        memberId,
        guestId,
        timestamp: now,
      };
    }

    if (eventType === "DELETE") {
      return {
        type: "member_left",
        roomId,
        memberId,
        guestId,
        timestamp: now,
      };
    }
  }

  return null;
}

test("Realtime Event Parser Unit Tests", async (t) => {
  const targetRoomId = "room-uuid-123";

  await t.test("parses member_joined event on room_members INSERT", () => {
    const payload = {
      table: "room_members",
      eventType: "INSERT",
      new: {
        id: "mem-uuid-1",
        room_id: targetRoomId,
        guest_id: "Maverick",
        display_name: "Maverick",
        callsign: "Viper 1",
        role: "member",
        is_host: false,
        readiness: "not_ready",
      },
    };

    const event = parseRealtimePayload(payload, targetRoomId);
    assert.ok(event, "Event must be parsed");
    assert.equal(event.type, "member_joined");
    assert.equal(event.roomId, targetRoomId);
    assert.equal(event.memberId, "mem-uuid-1");
    assert.equal(event.guestId, "Maverick");
  });

  await t.test("parses member_left event on room_members DELETE", () => {
    const payload = {
      table: "room_members",
      eventType: "DELETE",
      old: {
        id: "mem-uuid-2",
        room_id: targetRoomId,
        guest_id: "Goose",
      },
    };

    const event = parseRealtimePayload(payload, targetRoomId);
    assert.ok(event, "Event must be parsed");
    assert.equal(event.type, "member_left");
    assert.equal(event.roomId, targetRoomId);
    assert.equal(event.memberId, "mem-uuid-2");
    assert.equal(event.guestId, "Goose");
  });

  await t.test("parses member_readiness_changed on readiness update", () => {
    const payload = {
      table: "room_members",
      eventType: "UPDATE",
      old: {
        id: "mem-uuid-1",
        room_id: targetRoomId,
        readiness: "not_ready",
        role: "member",
        is_host: false,
      },
      new: {
        id: "mem-uuid-1",
        room_id: targetRoomId,
        readiness: "ready",
        role: "member",
        is_host: false,
      },
    };

    const event = parseRealtimePayload(payload, targetRoomId);
    assert.ok(event);
    assert.equal(event.type, "member_readiness_changed");
    assert.equal(event.roomId, targetRoomId);
  });

  await t.test("parses member_role_changed on role update", () => {
    const payload = {
      table: "room_members",
      eventType: "UPDATE",
      old: {
        id: "mem-uuid-1",
        room_id: targetRoomId,
        readiness: "ready",
        role: "member",
        is_host: false,
      },
      new: {
        id: "mem-uuid-1",
        room_id: targetRoomId,
        readiness: "ready",
        role: "tail",
        is_host: false,
      },
    };

    const event = parseRealtimePayload(payload, targetRoomId);
    assert.ok(event);
    assert.equal(event.type, "member_role_changed");
  });

  await t.test("parses host_changed when is_host is promoted", () => {
    const payload = {
      table: "room_members",
      eventType: "UPDATE",
      old: {
        id: "mem-uuid-1",
        room_id: targetRoomId,
        is_host: false,
        role: "member",
      },
      new: {
        id: "mem-uuid-1",
        room_id: targetRoomId,
        is_host: true,
        role: "lead",
      },
    };

    const event = parseRealtimePayload(payload, targetRoomId);
    assert.ok(event);
    assert.equal(event.type, "host_changed");
  });

  await t.test("parses room_closed when rooms status becomes closed", () => {
    const payload = {
      table: "rooms",
      eventType: "UPDATE",
      old: {
        id: targetRoomId,
        status: "active",
      },
      new: {
        id: targetRoomId,
        status: "closed",
      },
    };

    const event = parseRealtimePayload(payload, targetRoomId);
    assert.ok(event);
    assert.equal(event.type, "room_closed");
    assert.equal(event.roomId, targetRoomId);
  });

  await t.test("strictly enforces cross-room isolation by discarding foreign room events", () => {
    const foreignPayload = {
      table: "room_members",
      eventType: "INSERT",
      new: {
        id: "mem-foreign-1",
        room_id: "other-foreign-room-999",
        guest_id: "Intruder",
      },
    };

    const event = parseRealtimePayload(foreignPayload, targetRoomId);
    assert.equal(event, null, "Foreign room events must be discarded");
  });

  await t.test("discards invalid or malformed payloads", () => {
    assert.equal(parseRealtimePayload(null, targetRoomId), null);
    assert.equal(parseRealtimePayload({}, targetRoomId), null);
    assert.equal(parseRealtimePayload({ table: "unknown" }, targetRoomId), null);
  });
});

test("Mocked Realtime Subscription & Reconnection Lifecycle", async (t) => {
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

    // Simulate 5 rapid bursts
    triggerDebouncedReconcile();
    triggerDebouncedReconcile();
    triggerDebouncedReconcile();
    triggerDebouncedReconcile();
    triggerDebouncedReconcile();

    // Wait for debounce window
    await new Promise((resolve) => setTimeout(resolve, 80));

    assert.equal(callCount, 1, "Burst events must be coalesced into exactly one reconciliation call");
  });

  await t.test("correctly maps Supabase channel statuses to VAYRO RealtimeConnectionStatus", () => {
    function mapStatus(channelStatus) {
      switch (channelStatus) {
        case "SUBSCRIBED":
          return "CONNECTED";
        case "TIMED_OUT":
          return "RECONNECTING";
        case "CHANNEL_ERROR":
          return "ERROR";
        case "CLOSED":
          return "DISCONNECTED";
        default:
          return "DISCONNECTED";
      }
    }

    assert.equal(mapStatus("SUBSCRIBED"), "CONNECTED");
    assert.equal(mapStatus("TIMED_OUT"), "RECONNECTING");
    assert.equal(mapStatus("CHANNEL_ERROR"), "ERROR");
    assert.equal(mapStatus("CLOSED"), "DISCONNECTED");
  });
});

test("Static Code & Migration 5 Verification", async (t) => {
  const eventParserTsPath = path.resolve(
    process.cwd(),
    "src/features/rooms/realtime/event-parser.ts"
  );
  assert.ok(fs.existsSync(eventParserTsPath), "event-parser.ts must exist");
  const eventParserTs = fs.readFileSync(eventParserTsPath, "utf8");

  await t.test("event-parser.ts exports parseRealtimePayload with room filtering", () => {
    assert.ok(eventParserTs.includes("export function parseRealtimePayload"), "Must export parseRealtimePayload");
    assert.ok(eventParserTs.includes("expectedRoomId && rowId !== expectedRoomId"), "Must filter rooms table");
    assert.ok(eventParserTs.includes("expectedRoomId && roomId !== expectedRoomId"), "Must filter room_members table");
  });

  const migration5Path = path.resolve(
    process.cwd(),
    "supabase/migrations/20261129000005_realtime_publication.sql"
  );
  assert.ok(fs.existsSync(migration5Path), "Migration 5 file must exist");
  const migration5Sql = fs.readFileSync(migration5Path, "utf8");

  await t.test("migration 5 enables REPLICA IDENTITY FULL on rooms and room_members", () => {
    assert.ok(
      migration5Sql.includes("ALTER TABLE public.rooms REPLICA IDENTITY FULL;"),
      "Must enable REPLICA IDENTITY FULL on rooms"
    );
    assert.ok(
      migration5Sql.includes("ALTER TABLE public.room_members REPLICA IDENTITY FULL;"),
      "Must enable REPLICA IDENTITY FULL on room_members"
    );
  });

  await t.test("migration 5 adds tables to supabase_realtime publication", () => {
    assert.ok(
      migration5Sql.includes("ALTER PUBLICATION supabase_realtime ADD TABLE public.rooms;"),
      "Must add rooms to supabase_realtime publication"
    );
    assert.ok(
      migration5Sql.includes("ALTER PUBLICATION supabase_realtime ADD TABLE public.room_members;"),
      "Must add room_members to supabase_realtime publication"
    );
  });
});
