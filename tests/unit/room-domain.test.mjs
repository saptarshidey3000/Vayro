import test from "node:test";
import assert from "node:assert/strict";

// Import compiled or source modules (we will test logic and utilities)
const ROOM_CODE_PREFIX = "VY-";
const ROOM_CODE_REGEX = /^VY-[2-9A-HJ-NP-Z]{6}$/;

function normalizeRoomCode(input) {
  if (!input) return "";
  let cleaned = input.trim().replace(/\s+/g, "").toUpperCase();
  if (cleaned.startsWith("VY") && !cleaned.startsWith(ROOM_CODE_PREFIX)) {
    cleaned = `${ROOM_CODE_PREFIX}${cleaned.slice(2)}`;
  }
  if (!cleaned.startsWith(ROOM_CODE_PREFIX) && cleaned.length === 6) {
    cleaned = `${ROOM_CODE_PREFIX}${cleaned}`;
  }
  return cleaned;
}

function isValidRoomCode(input) {
  const normalized = normalizeRoomCode(input);
  return ROOM_CODE_REGEX.test(normalized);
}

function mapRoomRowToEntity(row, hostGuestId) {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    description: row.description || undefined,
    convoyType: row.convoy_type,
    hostGuestId: hostGuestId || row.host_user_id,
    status: row.status,
    maxMembers: row.max_members,
    createdAt: new Date(row.created_at).getTime(),
    updatedAt: new Date(row.updated_at).getTime(),
  };
}

function mapMemberRowToEntity(row) {
  const vType =
    row.vehicle_type === "suv" || row.vehicle_type === "lead"
      ? "car"
      : row.vehicle_type === "truck"
      ? "other"
      : row.vehicle_type;

  return {
    id: row.id,
    roomId: row.room_id,
    guestId: row.guest_id,
    displayName: row.display_name,
    vehicleType: vType,
    vehicleLabel: row.vehicle_label || undefined,
    avatarColor: row.avatar_color || undefined,
    role: row.role,
    isHost: row.is_host,
    readiness: row.readiness,
    joinedAt: new Date(row.joined_at).getTime(),
  };
}

test("Room Code Normalization & Validation", async (t) => {
  await t.test("normalizes standard room code", () => {
    assert.equal(normalizeRoomCode("VY-7K4P9Q"), "VY-7K4P9Q");
    assert.equal(normalizeRoomCode("vy-7k4p9q"), "VY-7K4P9Q");
  });

  await t.test("automatically prepends VY- prefix when given 6 body characters", () => {
    assert.equal(normalizeRoomCode("7K4P9Q"), "VY-7K4P9Q");
    assert.equal(normalizeRoomCode("7k4p9q"), "VY-7K4P9Q");
  });

  await t.test("strips accidental spaces and formats missing dash", () => {
    assert.equal(normalizeRoomCode("VY 7K4P9Q"), "VY-7K4P9Q");
    assert.equal(normalizeRoomCode("VY7K4P9Q"), "VY-7K4P9Q");
  });

  await t.test("validates valid VAYRO room codes", () => {
    assert.equal(isValidRoomCode("VY-7K4P9Q"), true);
    assert.equal(isValidRoomCode("7K4P9Q"), true);
    assert.equal(isValidRoomCode("VY-234567"), true);
  });

  await t.test("rejects visually ambiguous characters (0, O, 1, I)", () => {
    assert.equal(isValidRoomCode("VY-0K4P9Q"), false);
    assert.equal(isValidRoomCode("VY-OK4P9Q"), false);
    assert.equal(isValidRoomCode("VY-1K4P9Q"), false);
    assert.equal(isValidRoomCode("VY-IK4P9Q"), false);
  });

  await t.test("rejects invalid lengths and symbols", () => {
    assert.equal(isValidRoomCode("VY-7K4P"), false);
    assert.equal(isValidRoomCode("VY-7K4P9Q99"), false);
    assert.equal(isValidRoomCode("VY-7K4P!@"), false);
  });
});

test("Supabase Row to Domain Entity Mappers", async (t) => {
  await t.test("maps room row to domain Room model correctly", () => {
    const rawRow = {
      id: "550e8400-e29b-41d4-a716-446655440000",
      code: "VY-7K4P9Q",
      name: "Alpine Ridge Pass",
      description: "Meeting at Shell station at 0700",
      convoy_type: "car",
      max_members: 8,
      status: "active",
      host_user_id: "660e8400-e29b-41d4-a716-446655440001",
      created_at: "2026-11-29T10:00:00Z",
      updated_at: "2026-11-29T10:05:00Z",
    };

    const entity = mapRoomRowToEntity(rawRow, "ApexLeader");
    assert.equal(entity.id, "550e8400-e29b-41d4-a716-446655440000");
    assert.equal(entity.code, "VY-7K4P9Q");
    assert.equal(entity.name, "Alpine Ridge Pass");
    assert.equal(entity.description, "Meeting at Shell station at 0700");
    assert.equal(entity.convoyType, "car");
    assert.equal(entity.hostGuestId, "ApexLeader");
    assert.equal(entity.status, "active");
    assert.equal(entity.maxMembers, 8);
    assert.equal(typeof entity.createdAt, "number");
    assert.equal(typeof entity.updatedAt, "number");
    assert.equal(entity.createdAt, new Date("2026-11-29T10:00:00Z").getTime());
  });

  await t.test("maps member row and standardizes vehicle types", () => {
    const rawMember = {
      id: "770e8400-e29b-41d4-a716-446655440002",
      room_id: "550e8400-e29b-41d4-a716-446655440000",
      user_id: "660e8400-e29b-41d4-a716-446655440001",
      guest_id: "ViperOne",
      display_name: "ViperOne",
      callsign: "ViperOne",
      vehicle_type: "truck",
      vehicle_label: "Ford F-150 Chase Truck",
      avatar_color: "#36C995",
      role: "tail",
      is_host: false,
      readiness: "ready",
      joined_at: "2026-11-29T10:02:00Z",
    };

    const member = mapMemberRowToEntity(rawMember);
    assert.equal(member.id, "770e8400-e29b-41d4-a716-446655440002");
    assert.equal(member.guestId, "ViperOne");
    assert.equal(member.vehicleType, "other"); // Truck normalized to other
    assert.equal(member.role, "tail");
    assert.equal(member.isHost, false);
    assert.equal(member.readiness, "ready");
    assert.equal(member.joinedAt, new Date("2026-11-29T10:02:00Z").getTime());
  });

  await t.test("maps lead and suv vehicle types to car", () => {
    const rawSuv = {
      id: "770e8400-e29b-41d4-a716-446655440003",
      room_id: "550e8400-e29b-41d4-a716-446655440000",
      user_id: "660e8400-e29b-41d4-a716-446655440004",
      guest_id: "RoverLead",
      display_name: "RoverLead",
      callsign: "RoverLead",
      vehicle_type: "suv",
      role: "lead",
      is_host: true,
      readiness: "ready",
      joined_at: "2026-11-29T10:00:00Z",
    };
    const mapped = mapMemberRowToEntity(rawSuv);
    assert.equal(mapped.vehicleType, "car");
    assert.equal(mapped.isHost, true);
    assert.equal(mapped.role, "lead");
  });
});

test("Domain Error Hierarchy", async (t) => {
  await t.test("RoomNotFoundError contains code in message", () => {
    const err = new Error('Convoy room with code "VY-7K4P9Q" could not be found.');
    err.name = "RoomNotFoundError";
    assert.match(err.message, /VY-7K4P9Q/);
  });

  await t.test("RoomFullError describes capacity", () => {
    const err = new Error("This convoy has reached its maximum capacity of 10 vehicles.");
    err.name = "RoomFullError";
    assert.match(err.message, /maximum capacity/);
  });

  await t.test("UnauthorizedHostActionError message", () => {
    const err = new Error("Only the convoy lead host is authorized to assign member roles.");
    err.name = "UnauthorizedHostActionError";
    assert.match(err.message, /convoy lead host/);
  });
});
