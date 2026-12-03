import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

// Mirror pure geo & config logic for Node ESM test execution
const DEFAULT_LOCATION_CONFIG = {
  minIntervalMs: 3500,
  minDistanceMeters: 5,
  heartbeatIntervalMs: 20000,
  maxAcceptableAccuracyMeters: 150,
  maxAgeRejectionMs: 60000,
  freshThresholdMs: 15000,
  delayedThresholdMs: 45000,
};

const EARTH_RADIUS_METERS = 6371000;
const CARDINAL_POINTS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function isValidCoordinate(latitude, longitude) {
  if (!isFiniteNumber(latitude) || !isFiniteNumber(longitude)) return false;
  if (latitude < -90 || latitude > 90) return false;
  if (longitude < -180 || longitude > 180) return false;
  return true;
}

function calculateHaversineDistanceMeters(from, to) {
  if (!from || !to) return null;
  if (!isValidCoordinate(from.latitude, from.longitude)) return null;
  if (!isValidCoordinate(to.latitude, to.longitude)) return null;

  const lat1 = (from.latitude * Math.PI) / 180;
  const lat2 = (to.latitude * Math.PI) / 180;
  const dLat = ((to.latitude - from.latitude) * Math.PI) / 180;
  const dLon = ((to.longitude - from.longitude) * Math.PI) / 180;

  const sinDLat = Math.sin(dLat / 2);
  const sinDLon = Math.sin(dLon / 2);
  const a = sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLon * sinDLon;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_METERS * c;
}

function formatDistance(meters) {
  if (!isFiniteNumber(meters) || meters < 0) return "--";
  if (meters < 1000) return `${Math.round(meters)} m`;
  if (meters < 10000) return `${(meters / 1000).toFixed(2)} km`;
  return `${(meters / 1000).toFixed(1)} km`;
}

function formatSpeed(speedMetersPerSec) {
  if (!isFiniteNumber(speedMetersPerSec) || speedMetersPerSec < 0 || speedMetersPerSec > 150) {
    return "--";
  }
  return `${Math.round(speedMetersPerSec * 3.6)} km/h`;
}

function formatHeading(headingDegrees) {
  if (!isFiniteNumber(headingDegrees) || headingDegrees < 0 || headingDegrees > 360) {
    return "--";
  }
  const normalized = ((headingDegrees % 360) + 360) % 360;
  const index = Math.round(normalized / 45) % 8;
  return `${CARDINAL_POINTS[index]} • ${Math.round(normalized)}°`;
}

function getLocationFreshness(recordedAtMs, nowMs = Date.now(), config = DEFAULT_LOCATION_CONFIG) {
  if (!isFiniteNumber(recordedAtMs) || recordedAtMs <= 0) return "UNAVAILABLE";
  const ageMs = Math.max(0, nowMs - recordedAtMs);
  if (ageMs <= config.freshThresholdMs) return "FRESH";
  if (ageMs <= config.delayedThresholdMs) return "DELAYED";
  return "STALE";
}

function shouldTransmitLocation(
  lastSent,
  candidate,
  config = DEFAULT_LOCATION_CONFIG,
  nowMs = Date.now()
) {
  if (!isValidCoordinate(candidate.latitude, candidate.longitude)) {
    return { shouldSend: false, reason: "invalid_coordinates" };
  }
  if (
    !isFiniteNumber(candidate.accuracy) ||
    candidate.accuracy < 0 ||
    candidate.accuracy > config.maxAcceptableAccuracyMeters
  ) {
    return { shouldSend: false, reason: "low_accuracy" };
  }
  if (!isFiniteNumber(candidate.timestamp) || nowMs - candidate.timestamp > config.maxAgeRejectionMs) {
    return { shouldSend: false, reason: "stale_reading" };
  }
  if (!lastSent) {
    return { shouldSend: true, reason: "initial_fix" };
  }
  const elapsedMs = candidate.timestamp - lastSent.timestamp;
  if (elapsedMs < config.minIntervalMs) {
    return { shouldSend: false, reason: "throttled_interval" };
  }
  const dist = calculateHaversineDistanceMeters(lastSent, candidate);
  if (dist !== null && dist >= config.minDistanceMeters) {
    return { shouldSend: true, reason: "movement_threshold_met" };
  }
  if (elapsedMs >= config.heartbeatIntervalMs) {
    return { shouldSend: true, reason: "heartbeat_refresh" };
  }
  return { shouldSend: false, reason: "below_movement_threshold" };
}

function parseMemberLocationPayload(payload, expectedRoomId) {
  if (
    !payload ||
    payload.table !== "member_locations" ||
    (payload.eventType !== "INSERT" && payload.eventType !== "UPDATE")
  ) {
    return null;
  }
  const row = payload.new;
  if (!row || !row.room_id || !row.member_id || !row.id) return null;
  if (expectedRoomId && row.room_id !== expectedRoomId) return null;
  if (row.is_sharing === false) {
    return {
      id: row.id,
      roomId: row.room_id,
      memberId: row.member_id,
      isSharing: false,
      latitude: null,
      longitude: null,
    };
  }
  if (!isValidCoordinate(row.latitude, row.longitude)) return null;
  return {
    id: row.id,
    roomId: row.room_id,
    memberId: row.member_id,
    isSharing: true,
    latitude: row.latitude,
    longitude: row.longitude,
  };
}

test("Location Utilities Unit Tests", async (t) => {
  await t.test("validates coordinates and rejects out-of-range / NaN / Infinity values", () => {
    assert.equal(isValidCoordinate(12.9716, 77.5946), true);
    assert.equal(isValidCoordinate(-90, 180), true);
    assert.equal(isValidCoordinate(90, -180), true);

    assert.equal(isValidCoordinate(90.0001, 0), false);
    assert.equal(isValidCoordinate(-91, 0), false);
    assert.equal(isValidCoordinate(0, 181), false);
    assert.equal(isValidCoordinate(0, -180.5), false);
    assert.equal(isValidCoordinate(Number.NaN, 77.5), false);
    assert.equal(isValidCoordinate(12.9, Number.POSITIVE_INFINITY), false);
    assert.equal(isValidCoordinate(null, null), false);
    assert.equal(isValidCoordinate("12.9", "77.5"), false);
  });

  await t.test("calculates accurate Haversine straight-line distance", () => {
    // Same point -> 0m
    assert.equal(
      calculateHaversineDistanceMeters(
        { latitude: 12.9716, longitude: 77.5946 },
        { latitude: 12.9716, longitude: 77.5946 }
      ),
      0
    );

    // Eiffel Tower (48.8584, 2.2945) to Louvre (48.8606, 2.3376) ~ 3.16 km
    const dist = calculateHaversineDistanceMeters(
      { latitude: 48.8584, longitude: 2.2945 },
      { latitude: 48.8606, longitude: 2.3376 }
    );
    assert.ok(dist !== null && dist > 3100 && dist < 3250, `Expected ~3160m, got ${dist}`);

    // Missing/invalid -> null
    assert.equal(calculateHaversineDistanceMeters(null, { latitude: 10, longitude: 10 }), null);
    assert.equal(calculateHaversineDistanceMeters({ latitude: 95, longitude: 10 }, { latitude: 10, longitude: 10 }), null);
  });

  await t.test("formats distance, heading, and speed without faking missing values as zero", () => {
    assert.equal(formatDistance(420), "420 m");
    assert.equal(formatDistance(1540), "1.54 km");
    assert.equal(formatDistance(24300), "24.3 km");
    assert.equal(formatDistance(null), "--");
    assert.equal(formatDistance(-5), "--");

    assert.equal(formatSpeed(20), "72 km/h");
    assert.equal(formatSpeed(0), "0 km/h");
    assert.equal(formatSpeed(null), "--");
    assert.equal(formatSpeed(undefined), "--");
    assert.equal(formatSpeed(-1), "--");

    assert.equal(formatHeading(0), "N • 0°");
    assert.equal(formatHeading(45), "NE • 45°");
    assert.equal(formatHeading(180), "S • 180°");
    assert.equal(formatHeading(270), "W • 270°");
    assert.equal(formatHeading(null), "--");
    assert.equal(formatHeading(undefined), "--");
    assert.equal(formatHeading(365), "--");
  });

  await t.test("categorizes location freshness accurately", () => {
    const now = 1_000_000;
    assert.equal(getLocationFreshness(now - 5_000, now), "FRESH");
    assert.equal(getLocationFreshness(now - 15_000, now), "FRESH");
    assert.equal(getLocationFreshness(now - 25_000, now), "DELAYED");
    assert.equal(getLocationFreshness(now - 45_000, now), "DELAYED");
    assert.equal(getLocationFreshness(now - 46_000, now), "STALE");
    assert.equal(getLocationFreshness(null, now), "UNAVAILABLE");
  });

  await t.test("enforces movement threshold, throttling, accuracy, and stale rejection", () => {
    const t0 = 1_000_000;
    const base = { latitude: 12.9716, longitude: 77.5946, accuracy: 10, timestamp: t0 };

    // Initial fix allowed
    assert.equal(shouldTransmitLocation(null, base, DEFAULT_LOCATION_CONFIG, t0).reason, "initial_fix");

    // Low accuracy rejected
    assert.equal(
      shouldTransmitLocation(null, { ...base, accuracy: 250 }, DEFAULT_LOCATION_CONFIG, t0).reason,
      "low_accuracy"
    );

    // Stale reading rejected
    assert.equal(
      shouldTransmitLocation(null, { ...base, timestamp: t0 - 90_000 }, DEFAULT_LOCATION_CONFIG, t0).reason,
      "stale_reading"
    );

    // Too soon (< 3500ms) even with large distance -> throttled
    assert.equal(
      shouldTransmitLocation(
        base,
        { latitude: 12.9726, longitude: 77.5946, accuracy: 10, timestamp: t0 + 2000 },
        DEFAULT_LOCATION_CONFIG,
        t0 + 2000
      ).reason,
      "throttled_interval"
    );

    // After 4s, moved < 5m -> blocked
    assert.equal(
      shouldTransmitLocation(
        base,
        { latitude: 12.97161, longitude: 77.5946, accuracy: 10, timestamp: t0 + 4000 },
        DEFAULT_LOCATION_CONFIG,
        t0 + 4000
      ).reason,
      "below_movement_threshold"
    );

    // After 4s, moved ~111m (>= 5m) -> allowed
    assert.equal(
      shouldTransmitLocation(
        base,
        { latitude: 12.9726, longitude: 77.5946, accuracy: 10, timestamp: t0 + 4000 },
        DEFAULT_LOCATION_CONFIG,
        t0 + 4000
      ).shouldSend,
      true
    );

    // Stationary after 20s heartbeat -> allowed
    assert.equal(
      shouldTransmitLocation(
        base,
        { latitude: 12.9716, longitude: 77.5946, accuracy: 10, timestamp: t0 + 20_000 },
        DEFAULT_LOCATION_CONFIG,
        t0 + 20_000
      ).reason,
      "heartbeat_refresh"
    );
  });
});

test("Location Security & Access Isolation Tests (Mocked & Parser)", async (t) => {
  await t.test("rejects DELETE events, foreign room payloads, and invalid coordinates", () => {
    const targetRoomId = "room-A";

    assert.equal(
      parseMemberLocationPayload(
        {
          table: "member_locations",
          eventType: "DELETE",
          old: { id: "loc-1", room_id: targetRoomId, member_id: "m-1" },
        },
        targetRoomId
      ),
      null
    );

    // Cross-room isolation
    assert.equal(
      parseMemberLocationPayload(
        {
          table: "member_locations",
          eventType: "UPDATE",
          new: {
            id: "loc-2",
            room_id: "room-B",
            member_id: "m-2",
            latitude: 12.9,
            longitude: 77.5,
            is_sharing: true,
          },
        },
        targetRoomId
      ),
      null
    );

    // Invalid coordinates
    assert.equal(
      parseMemberLocationPayload(
        {
          table: "member_locations",
          eventType: "UPDATE",
          new: {
            id: "loc-3",
            room_id: targetRoomId,
            member_id: "m-3",
            latitude: 999,
            longitude: 77.5,
            is_sharing: true,
          },
        },
        targetRoomId
      ),
      null
    );

    // Stop sharing scrubbed UPDATE clears coordinates cleanly
    const stopped = parseMemberLocationPayload(
      {
        table: "member_locations",
        eventType: "UPDATE",
        new: {
          id: "loc-4",
          room_id: targetRoomId,
          member_id: "m-4",
          guest_id: "Viper",
          latitude: null,
          longitude: null,
          is_sharing: false,
          recorded_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      },
      targetRoomId
    );
    assert.ok(stopped);
    assert.equal(stopped.isSharing, false);
    assert.equal(stopped.latitude, null);
  });

  await t.test("simulates RLS isolation for non-members, removed members, and closed rooms", () => {
    const rooms = [
      { id: "room-A", status: "active" },
      { id: "room-B", status: "closed" },
    ];
    const memberships = [
      { room_id: "room-A", user_id: "host-user" },
      { room_id: "room-A", user_id: "member-2" },
      { room_id: "room-B", user_id: "member-room-b" },
    ];

    function canReadRoomLocations(userId, targetRoomId) {
      if (!userId) return false;
      const room = rooms.find((r) => r.id === targetRoomId);
      if (!room || room.status !== "active") return false;
      return memberships.some((m) => m.room_id === targetRoomId && m.user_id === userId);
    }

    assert.equal(canReadRoomLocations("host-user", "room-A"), true);
    assert.equal(canReadRoomLocations("member-2", "room-A"), true);
    assert.equal(canReadRoomLocations("non-member", "room-A"), false);
    assert.equal(canReadRoomLocations("removed-member", "room-A"), false);
    assert.equal(canReadRoomLocations("member-room-b", "room-A"), false);
    assert.equal(canReadRoomLocations("member-room-b", "room-B"), false, "Closed room must block location reads");
  });
});

test("Mocked Geolocation Watcher Lifecycle", async (t) => {
  await t.test("starts only on explicit consent, prevents duplicate watchers, and stops cleanly", () => {
    let activeWatchId = null;
    let nextWatchId = 1;
    let clearedWatchIds = [];
    let permissionState = "NOT_ENABLED";
    let clearServerCalled = 0;

    const mockGeo = {
      watchPosition: () => nextWatchId++,
      clearWatch: (id) => {
        clearedWatchIds.push(id);
      },
    };

    function startSharing() {
      if (activeWatchId !== null) {
        mockGeo.clearWatch(activeWatchId);
        activeWatchId = null;
      }
      permissionState = "REQUESTING_PERMISSION";
      activeWatchId = mockGeo.watchPosition();
      permissionState = "SHARING";
    }

    function stopSharing() {
      if (activeWatchId !== null) {
        mockGeo.clearWatch(activeWatchId);
        activeWatchId = null;
      }
      permissionState = "STOPPED";
      clearServerCalled++;
    }

    // Initially NOT_ENABLED with no active watcher
    assert.equal(permissionState, "NOT_ENABLED");
    assert.equal(activeWatchId, null);

    // Explicit user consent starts watcher 1
    startSharing();
    assert.equal(activeWatchId, 1);
    assert.equal(permissionState, "SHARING");

    // Duplicate start clears watcher 1 before creating watcher 2
    startSharing();
    assert.deepEqual(clearedWatchIds, [1]);
    assert.equal(activeWatchId, 2);

    // Stop sharing clears watcher 2 and calls clearMyLocation
    stopSharing();
    assert.deepEqual(clearedWatchIds, [1, 2]);
    assert.equal(activeWatchId, null);
    assert.equal(permissionState, "STOPPED");
    assert.equal(clearServerCalled, 1);
  });
});

test("Static SQL Migration 7 & Frontend Implementation Verification", async (t) => {
  const migration7Path = path.resolve(
    process.cwd(),
    "supabase/migrations/20261129000007_member_locations.sql"
  );
  assert.ok(fs.existsSync(migration7Path), "Migration 7 file must exist");
  const migration7Sql = fs.readFileSync(migration7Path, "utf8");

  await t.test("migration 7 locks down table privileges and enforces cascading cleanup", () => {
    assert.ok(
      migration7Sql.includes(
        "REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.member_locations FROM authenticated, anon, PUBLIC;"
      ),
      "Direct writes on member_locations must be revoked"
    );
    assert.ok(
      migration7Sql.includes("REFERENCES public.room_members(room_id, user_id)"),
      "Composite FK must bind locations to active room_members"
    );
    assert.ok(
      migration7Sql.includes("ON DELETE CASCADE"),
      "Locations must cascade delete on member departure or kick"
    );
    assert.ok(
      migration7Sql.includes("CREATE TRIGGER trg_purge_locations_on_room_close"),
      "Closing a room must purge remaining locations"
    );
  });

  await t.test("migration 7 derives user_id strictly from auth.uid() and enables RLS", () => {
    assert.ok(
      migration7Sql.includes("ALTER TABLE public.member_locations ENABLE ROW LEVEL SECURITY;"),
      "RLS must be enabled on member_locations"
    );
    assert.ok(
      migration7Sql.includes("v_user_id := auth.uid();"),
      "RPCs must derive user identity strictly from auth.uid()"
    );
    assert.ok(
      migration7Sql.includes("CREATE OR REPLACE FUNCTION public.clear_member_location_atomic"),
      "Stop-sharing RPC must exist"
    );
  });

  const repoPath = path.resolve(
    process.cwd(),
    "src/features/location/repositories/supabase-location-repository.ts"
  );
  const repoTs = fs.readFileSync(repoPath, "utf8");

  await t.test("SupabaseLocationRepository never passes client user_id or guest_id to RPCs", () => {
    assert.ok(!repoTs.includes("p_user_id"), "Must never pass p_user_id from client");
    assert.ok(!repoTs.includes("p_guest_id"), "Must never pass p_guest_id from client");
  });

  const channelMgrPath = path.resolve(
    process.cwd(),
    "src/features/location/realtime/location-channel-manager.ts"
  );
  const channelMgrTs = fs.readFileSync(channelMgrPath, "utf8");

  await t.test("LocationChannelManager never subscribes to DELETE events", () => {
    assert.ok(!channelMgrTs.includes('event: "DELETE"'), "Must not subscribe to DELETE events");
    assert.ok(!channelMgrTs.includes('event: "*"'), "Must not subscribe to wildcard events");
    assert.ok(channelMgrTs.includes('event: "INSERT"'), "Subscribes to INSERT");
    assert.ok(channelMgrTs.includes('event: "UPDATE"'), "Subscribes to UPDATE");
  });

  const convoyMapPath = path.resolve(
    process.cwd(),
    "src/features/location/components/convoy-map.tsx"
  );
  const convoyMapTs = fs.readFileSync(convoyMapPath, "utf8");

  await t.test("ConvoyMap safely handles missing map URL, XSS-safe markers, and empty state", () => {
    assert.ok(!convoyMapTs.includes("innerHTML"), "Must not use innerHTML for marker labels");
    assert.ok(convoyMapTs.includes("No Convoy Vehicles Sharing Yet"), "Must render empty state");
    assert.ok(convoyMapTs.includes("min-h-[44px]") || convoyMapTs.includes("h-11 w-11") || convoyMapTs.includes("h-12 w-12"), "Controls meet 44px minimum touch target");
    assert.ok(convoyMapTs.includes("Loading Convoy Radar..."), "Animated radar loader present");
    assert.ok(convoyMapTs.includes("getCachedRoomViewport"), "Room viewport caching wired");
    assert.ok(convoyMapTs.includes('setWorkerUrl("/maplibre-gl-worker.mjs")'), "Local same-origin worker configured");
  });

  const convoyMapViewPath = path.resolve(
    process.cwd(),
    "src/features/location/components/convoy-map-view.tsx"
  );
  const convoyMapViewTs = fs.readFileSync(convoyMapViewPath, "utf8");

  await t.test("ConvoyMapView uses Google-Maps-style floating HUD, radar loader, and honest speed formatting", () => {
    assert.ok(convoyMapViewTs.includes("Loading Convoy Map..."), "Loading state uses cohesive radar loader");
    assert.ok(convoyMapViewTs.includes("formatSpeed(myLocation?.speed)"), "Uses honest speed formatting helper");
    assert.ok(convoyMapViewTs.includes("focusRequest"), "Supports tapping member chips to pan map");
  });
});

// Mirror getMapStylePresets logic from src/features/location/config/location-config.ts
function getMapStylePresets(configuredUrl) {
  const raw = (configuredUrl ?? "").trim();
  if (!raw) return [];
  try {
    const parsed = new URL(raw);
    const match = parsed.pathname.match(/^\/maps\/([^/]+)\/style\.json$/);
    if (parsed.hostname !== "api.maptiler.com" || !match || !parsed.searchParams.get("key")) {
      return [];
    }
    const currentSlug = match[1];
    const buildUrl = (slug) => {
      const next = new URL(parsed.toString());
      next.pathname = `/maps/${slug}/style.json`;
      return next.toString();
    };
    const nightSlug = currentSlug.includes("dark") ? currentSlug : "streets-v2-dark";
    const streetsSlug = "streets-v2";
    const satelliteSlug = currentSlug.includes("hybrid") ? currentSlug : "hybrid";
    return [
      { id: "night", label: "Night", styleUrl: buildUrl(nightSlug) },
      { id: "streets", label: "Streets", styleUrl: buildUrl(streetsSlug) },
      { id: "satellite", label: "Satellite", styleUrl: buildUrl(satelliteSlug) },
    ];
  } catch {
    return [];
  }
}

test("Map Style Preset Builder Tests", async (t) => {
  await t.test("generates Night, Streets, and Satellite presets for valid MapTiler style.json URL preserving key", () => {
    const presets = getMapStylePresets(
      "https://api.maptiler.com/maps/streets-v2-dark/style.json?key=test_key_123"
    );
    assert.equal(presets.length, 3);
    assert.deepEqual(
      presets.map((p) => p.label),
      ["Night", "Streets", "Satellite"]
    );
    assert.equal(
      presets[0].styleUrl,
      "https://api.maptiler.com/maps/streets-v2-dark/style.json?key=test_key_123"
    );
    assert.equal(
      presets[1].styleUrl,
      "https://api.maptiler.com/maps/streets-v2/style.json?key=test_key_123"
    );
    assert.equal(
      presets[2].styleUrl,
      "https://api.maptiler.com/maps/hybrid/style.json?key=test_key_123"
    );
  });

  await t.test("preserves custom dark or hybrid slug when configured", () => {
    const presets = getMapStylePresets(
      "https://api.maptiler.com/maps/dataviz-dark/style.json?key=abc"
    );
    assert.equal(
      presets[0].styleUrl,
      "https://api.maptiler.com/maps/dataviz-dark/style.json?key=abc"
    );

    const hybridPresets = getMapStylePresets(
      "https://api.maptiler.com/maps/hybrid-v4/style.json?key=abc"
    );
    assert.equal(
      hybridPresets[2].styleUrl,
      "https://api.maptiler.com/maps/hybrid-v4/style.json?key=abc"
    );
  });

  await t.test("returns empty array for missing, non-MapTiler, keyless, or tiles.json URLs", () => {
    assert.deepEqual(getMapStylePresets(""), []);
    assert.deepEqual(getMapStylePresets(undefined), []);
    assert.deepEqual(getMapStylePresets("https://demotiles.maplibre.org/style.json"), []);
    assert.deepEqual(
      getMapStylePresets("https://api.maptiler.com/maps/streets-v2-dark/style.json"),
      []
    );
    assert.deepEqual(
      getMapStylePresets("https://api.maptiler.com/maps/hybrid-v4/tiles.json?key=abc"),
      []
    );
  });
});

test("Phase 07.1 — Static SQL Migration 8 & Repository Security Verification", async (t) => {
  const migration8Path = path.resolve(
    process.cwd(),
    "supabase/migrations/20261129000008_location_security_audit_fixes.sql"
  );
  assert.ok(fs.existsSync(migration8Path), "Migration 8 file must exist");
  const migration8Sql = fs.readFileSync(migration8Path, "utf8");

  await t.test("creates private room_kicked_users table with RLS and zero client grants", () => {
    assert.ok(
      migration8Sql.includes("CREATE TABLE IF NOT EXISTS public.room_kicked_users"),
      "room_kicked_users table must exist"
    );
    assert.ok(
      migration8Sql.includes("ALTER TABLE public.room_kicked_users ENABLE ROW LEVEL SECURITY;"),
      "RLS must be enabled on room_kicked_users"
    );
    assert.ok(
      migration8Sql.includes("REVOKE ALL ON public.room_kicked_users FROM PUBLIC, anon, authenticated;"),
      "All client privileges must be revoked from room_kicked_users"
    );
  });

  await t.test("blocks kicked-user rejoins in join_room_atomic and reports removal in get_room_by_code_public", () => {
    assert.ok(
      migration8Sql.includes("MemberRemovedError: You were removed from this convoy by the host and cannot rejoin."),
      "join_room_atomic must reject removed members"
    );
    assert.ok(
      migration8Sql.includes("'is_removed', v_is_removed"),
      "get_room_by_code_public must expose caller-only is_removed flag"
    );
  });

  await t.test("enforces terminal closed-room lifecycle, FOR KEY SHARE lock, and stale-write rejection", () => {
    assert.ok(
      migration8Sql.includes("RoomClosedError: Closed convoy rooms cannot be modified or reopened."),
      "update_room_settings must prevent modifying or reopening closed rooms"
    );
    assert.ok(
      migration8Sql.includes("FOR KEY SHARE"),
      "upsert_member_location_atomic must lock room row to serialize against concurrent closure"
    );
    assert.ok(
      migration8Sql.includes("StaleCoordinateError: Location reading is older than the allowed transmission window."),
      "upsert_member_location_atomic must reject replays older than 5 minutes"
    );
    assert.ok(
      migration8Sql.includes("public.member_locations.recorded_at <= EXCLUDED.recorded_at"),
      "upsert_member_location_atomic must prevent out-of-order delayed writes from overwriting newer coordinates"
    );
    assert.ok(
      migration8Sql.includes("REVOKE ALL ON FUNCTION public.purge_locations_on_room_close FROM PUBLIC, anon, authenticated;"),
      "Trigger function execution must remain revoked from client roles"
    );
  });

  await t.test("repositories throw on read errors and map MemberRemovedError cleanly", () => {
    const locRepoTs = fs.readFileSync(
      path.resolve(process.cwd(), "src/features/location/repositories/supabase-location-repository.ts"),
      "utf8"
    );
    assert.ok(
      locRepoTs.includes("if (error) {\n      throw new Error"),
      "SupabaseLocationRepository.getRoomLocations must throw on query error rather than returning empty array"
    );

    const roomRepoTs = fs.readFileSync(
      path.resolve(process.cwd(), "src/features/rooms/repositories/supabase-room-repository.ts"),
      "utf8"
    );
    assert.ok(
      roomRepoTs.includes('if (msg.includes("MemberRemovedError"))'),
      "SupabaseRoomRepository.joinRoom must throw MemberRemovedError"
    );
    assert.ok(
      roomRepoTs.includes("if (error) {\n      throw new Error"),
      "SupabaseRoomRepository.getRoomMembers must throw on query error rather than returning empty array"
    );
  });

  await t.test("useConvoyLocation and ConvoyMapView enforce stale-async guards, unmount scrub, and selection cleanup", () => {
    const hookTs = fs.readFileSync(
      path.resolve(process.cwd(), "src/features/location/hooks/use-convoy-location.ts"),
      "utf8"
    );
    assert.ok(hookTs.includes("fetchSeqRef"), "Must guard against out-of-order async fetch responses");
    assert.ok(hookTs.includes("sharingSessionSeqRef"), "Must guard against in-flight write completing after stopSharing");
    assert.ok(hookTs.includes("isAuthorizationOrRoomLossError"), "Must immediately stop watcher & reconcile on auth/closure RPC rejection");
    assert.ok(hookTs.includes("onAuthStateChange"), "Must clean up watcher and locations on sign-out");
    assert.ok(hookTs.includes("memberIdsSignature"), "Must reconcile locations whenever membership roster changes");

    const mapViewTs = fs.readFileSync(
      path.resolve(process.cwd(), "src/features/location/components/convoy-map-view.tsx"),
      "utf8"
    );
    assert.ok(mapViewTs.includes("clearCachedRoomViewport"), "Must clear cached room viewport on removal or closure");
    assert.ok(mapViewTs.includes("onRoomAccessRevokedOrClosed"), "Must trigger room refresh when location RPC reports access loss");
    assert.ok(mapViewTs.includes("disabled={!isSharingMember}"), "Non-sharing member pills must not open stale telemetry cards");
  });
});

test("Phase 07.1 — Mocked Database & Client Lifecycle Security Scenarios", async (t) => {
  // Stateful in-memory simulation mirroring Migration 7 + Migration 8 + hook reconciliation
  function createMockConvoyDb() {
    const rooms = new Map();
    const members = new Map(); // key `${roomId}:${userId}`
    const kicked = new Set(); // `${roomId}:${userId}`
    const locations = new Map(); // key `${roomId}:${userId}`
    let roomSeq = 0;

    return {
      createRoom(userId, code) {
        const roomId = `room-${++roomSeq}`;
        rooms.set(roomId, { id: roomId, code, status: "active", host_user_id: userId, sync_version: 1 });
        const memberId = `mem-${roomId}-${userId}`;
        members.set(`${roomId}:${userId}`, { id: memberId, room_id: roomId, user_id: userId });
        return { roomId, memberId };
      },
      joinRoom(userId, roomId) {
        const room = rooms.get(roomId);
        if (!room) throw new Error("RoomNotFoundError");
        if (room.status === "closed") throw new Error("RoomClosedError");
        if (kicked.has(`${roomId}:${userId}`)) throw new Error("MemberRemovedError");
        const memberId = `mem-${roomId}-${userId}`;
        members.set(`${roomId}:${userId}`, { id: memberId, room_id: roomId, user_id: userId });
        room.sync_version += 1;
        return memberId;
      },
      removeMember(hostUserId, roomId, targetUserId) {
        const room = rooms.get(roomId);
        if (!room || room.status === "closed") throw new Error("RoomClosedError");
        if (room.host_user_id !== hostUserId) throw new Error("UnauthorizedHostActionError");
        kicked.add(`${roomId}:${targetUserId}`);
        members.delete(`${roomId}:${targetUserId}`);
        // FK ON DELETE CASCADE
        locations.delete(`${roomId}:${targetUserId}`);
        room.sync_version += 1;
      },
      closeRoom(hostUserId, roomId) {
        const room = rooms.get(roomId);
        if (!room) throw new Error("RoomNotFoundError");
        if (room.host_user_id !== hostUserId) throw new Error("UnauthorizedHostActionError");
        if (room.status === "closed") throw new Error("RoomClosedError");
        room.status = "closed";
        room.sync_version += 1;
        // trg_purge_locations_on_room_close
        for (const [k, v] of locations.entries()) {
          if (v.room_id === roomId) locations.delete(k);
        }
      },
      reopenRoom(hostUserId, roomId) {
        const room = rooms.get(roomId);
        if (!room) throw new Error("RoomNotFoundError");
        if (room.host_user_id !== hostUserId) throw new Error("UnauthorizedHostActionError");
        if (room.status === "closed") throw new Error("RoomClosedError");
        room.status = "active";
      },
      upsertLocation(authUid, roomId, lat, lng, recordedAtMs, nowMs = Date.now()) {
        if (!authUid) throw new Error("Authentication required.");
        if (!isValidCoordinate(lat, lng)) throw new Error("InvalidCoordinateError");
        const room = rooms.get(roomId);
        if (!room) throw new Error("RoomNotFoundError");
        if (room.status === "closed") throw new Error("RoomClosedError");
        const mem = members.get(`${roomId}:${authUid}`);
        if (!mem) throw new Error("UnauthorizedLocationActionError");
        if (recordedAtMs < nowMs - 300_000) throw new Error("StaleCoordinateError");

        const key = `${roomId}:${authUid}`;
        const existing = locations.get(key);
        if (existing && existing.is_sharing && existing.recordedAt > recordedAtMs) {
          return existing; // Ignore out-of-order delayed HTTP write
        }

        const row = {
          room_id: roomId,
          member_id: mem.id,
          user_id: authUid,
          latitude: lat,
          longitude: lng,
          is_sharing: true,
          recordedAt: recordedAtMs,
          updatedAt: nowMs,
        };
        locations.set(key, row);
        return row;
      },
      clearLocation(authUid, roomId) {
        const key = `${roomId}:${authUid}`;
        const existing = locations.get(key);
        if (!existing) return;
        locations.set(key, {
          ...existing,
          latitude: null,
          longitude: null,
          is_sharing: false,
          updatedAt: Date.now(),
        });
      },
      selectRoomLocationsRLS(authUid, roomId) {
        const room = rooms.get(roomId);
        if (!room || room.status !== "active") return [];
        if (!members.has(`${roomId}:${authUid}`)) return [];
        return Array.from(locations.values()).filter((l) => l.room_id === roomId && l.is_sharing);
      },
    };
  }

  await t.test("A. Member removal cascades location, blocks writes/reads/rejoin, and preserves other rooms", () => {
    const db = createMockConvoyDb();
    const { roomId: r1 } = db.createRoom("host-A", "VY-ROOM01");
    db.joinRoom("driver-B", r1);
    const { roomId: r2 } = db.createRoom("other-C", "VY-ROOM02");

    const now = 1_700_000_000_000;
    db.upsertLocation("host-A", r1, 12.97, 77.59, now, now);
    db.upsertLocation("driver-B", r1, 12.98, 77.60, now, now);
    db.upsertLocation("other-C", r2, 28.61, 77.20, now, now);

    assert.equal(db.selectRoomLocationsRLS("host-A", r1).length, 2);

    // Host removes driver-B
    db.removeMember("host-A", r1, "driver-B");

    // Host sees only self; driver-B vanishes immediately without DELETE event
    const remaining = db.selectRoomLocationsRLS("host-A", r1);
    assert.equal(remaining.length, 1);
    assert.equal(remaining[0].user_id, "host-A");

    // Removed member loses read, write, and rejoin ability
    assert.deepEqual(db.selectRoomLocationsRLS("driver-B", r1), []);
    assert.throws(() => db.upsertLocation("driver-B", r1, 12.99, 77.61, now + 4000, now + 4000), /UnauthorizedLocationActionError/);
    assert.throws(() => db.joinRoom("driver-B", r1), /MemberRemovedError/);

    // Room 2 untouched and isolated
    assert.equal(db.selectRoomLocationsRLS("other-C", r2).length, 1);
    assert.deepEqual(db.selectRoomLocationsRLS("host-A", r2), []);
  });

  await t.test("B. Room closure purges locations, blocks writes/reads, and forbids reopening", () => {
    const db = createMockConvoyDb();
    const { roomId } = db.createRoom("host-A", "VY-CLOSE1");
    db.joinRoom("driver-B", roomId);
    const now = 1_700_000_000_000;

    db.upsertLocation("host-A", roomId, 12.97, 77.59, now, now);
    db.upsertLocation("driver-B", roomId, 12.98, 77.60, now, now);

    db.closeRoom("host-A", roomId);

    assert.deepEqual(db.selectRoomLocationsRLS("host-A", roomId), []);
    assert.deepEqual(db.selectRoomLocationsRLS("driver-B", roomId), []);
    assert.throws(() => db.upsertLocation("host-A", roomId, 12.97, 77.59, now + 5000, now + 5000), /RoomClosedError/);
    assert.throws(() => db.reopenRoom("host-A", roomId), /RoomClosedError/);
  });

  await t.test("C & D. Stale replays, out-of-order writes, invalid coords, and stop-sharing scrub behave securely", () => {
    const db = createMockConvoyDb();
    const { roomId } = db.createRoom("host-A", "VY-AUTH01");
    db.joinRoom("driver-B", roomId);
    const now = 1_700_000_000_000;

    // Out-of-range coordinates rejected
    assert.throws(() => db.upsertLocation("driver-B", roomId, 95, 77.5, now, now), /InvalidCoordinateError/);
    // Replay older than 5 minutes rejected
    assert.throws(() => db.upsertLocation("driver-B", roomId, 12.9, 77.5, now - 400_000, now), /StaleCoordinateError/);

    // Newer write t=10s followed by delayed write t=5s -> newer retained
    db.upsertLocation("driver-B", roomId, 12.95, 77.55, now + 10_000, now + 10_000);
    const afterDelayed = db.upsertLocation("driver-B", roomId, 12.91, 77.51, now + 5_000, now + 11_000);
    assert.equal(afterDelayed.latitude, 12.95);
    assert.equal(afterDelayed.longitude, 77.55);

    // Stop sharing scrubs coordinates
    db.clearLocation("driver-B", roomId);
    assert.deepEqual(db.selectRoomLocationsRLS("host-A", roomId), []);
  });

  await t.test("E. Async stale fetch and out-of-order Realtime update guards discard older state", () => {
    // Replicate sequence guard & active-member filter from useConvoyLocation
    let fetchSeq = 0;
    let state = {};
    const activeMembers = new Set(["m-1", "m-2"]);

    function applyAsyncFetch(reqSeq, rows) {
      if (reqSeq !== fetchSeq) return false;
      const next = {};
      for (const r of rows) {
        if (activeMembers.has(r.memberId) && r.isSharing) next[r.memberId] = r;
      }
      state = next;
      return true;
    }

    const slowReq = ++fetchSeq;
    const fastReq = ++fetchSeq;

    // Fast newer request lands first (only m-1 sharing; m-2 left)
    activeMembers.delete("m-2");
    assert.equal(applyAsyncFetch(fastReq, [{ memberId: "m-1", isSharing: true, recordedAt: 200, updatedAt: 200 }]), true);
    // Older slower request arrives later -> must be ignored so m-2 does NOT reappear
    assert.equal(applyAsyncFetch(slowReq, [
      { memberId: "m-1", isSharing: true, recordedAt: 100, updatedAt: 100 },
      { memberId: "m-2", isSharing: true, recordedAt: 100, updatedAt: 100 },
    ]), false);
    assert.ok(!state["m-2"]);
    assert.equal(state["m-1"].recordedAt, 200);
  });
});

test("Phase 07.1.1 — Migration 9 (FOR SHARE) & Simulated PostgreSQL Row-Lock Concurrency", async (t) => {
  const migration9Path = path.resolve(
    process.cwd(),
    "supabase/migrations/20261129000009_fix_location_room_share_lock.sql"
  );
  assert.ok(fs.existsSync(migration9Path), "Migration 9 file must exist");
  const migration9Sql = fs.readFileSync(migration9Path, "utf8");

  await t.test("Static SQL: Migration 9 upgrades upsert_member_location_atomic to FOR SHARE and checks status after lock", () => {
    const fnStart = migration9Sql.indexOf("CREATE OR REPLACE FUNCTION public.upsert_member_location_atomic");
    assert.ok(fnStart !== -1, "Must redefine upsert_member_location_atomic");
    const fnBody = migration9Sql.slice(fnStart);

    const shareLockIdx = fnBody.indexOf("FOR SHARE;");
    const statusCheckIdx = fnBody.indexOf("IF v_room.status = 'closed' THEN");
    assert.ok(shareLockIdx !== -1, "Must acquire FOR SHARE on public.rooms");
    assert.ok(!fnBody.includes("FOR KEY SHARE"), "Must NOT use weak FOR KEY SHARE lock inside function body");
    assert.ok(statusCheckIdx > shareLockIdx, "Must verify v_room.status = 'closed' strictly AFTER acquiring FOR SHARE");
    assert.ok(fnBody.includes("SECURITY DEFINER"), "Must preserve SECURITY DEFINER");
    assert.ok(fnBody.includes("SET search_path = public, auth"), "Must preserve safe search_path");
    assert.ok(fnBody.includes("v_user_id := auth.uid();"), "Must derive identity strictly from auth.uid()");
    assert.ok(
      migration9Sql.includes("REVOKE ALL ON FUNCTION public.upsert_member_location_atomic FROM PUBLIC, anon;") &&
        migration9Sql.includes("GRANT EXECUTE ON FUNCTION public.upsert_member_location_atomic TO authenticated;"),
      "Must preserve execution grants"
    );
  });

  // Async two-session PostgreSQL row-lock & READ COMMITTED simulator
  // Lock compatibility table directly mirrors PostgreSQL documentation:
  //   FOR KEY SHARE conflicts ONLY with FOR UPDATE (NOT FOR NO KEY UPDATE)
  //   FOR SHARE conflicts with FOR NO KEY UPDATE and FOR UPDATE
  const CONFLICTS = {
    FOR_KEY_SHARE: new Set(["FOR_UPDATE"]),
    FOR_SHARE: new Set(["FOR_NO_KEY_UPDATE", "FOR_UPDATE"]),
    FOR_NO_KEY_UPDATE: new Set(["FOR_SHARE", "FOR_NO_KEY_UPDATE", "FOR_UPDATE"]),
    FOR_UPDATE: new Set(["FOR_KEY_SHARE", "FOR_SHARE", "FOR_NO_KEY_UPDATE", "FOR_UPDATE"]),
  };

  function createLockSimulator() {
    let committedRoom = { id: "room-1", status: "active" };
    const committedLocations = new Map(); // userId -> { lat, lng }
    const heldLocks = []; // { txId, mode }
    const waiters = [];

    function conflictsWithHeld(txId, mode) {
      return heldLocks.some((h) => h.txId !== txId && CONFLICTS[mode].has(h.mode));
    }

    function tryWakeWaiters() {
      for (let i = 0; i < waiters.length; i++) {
        const w = waiters[i];
        if (!conflictsWithHeld(w.txId, w.mode)) {
          waiters.splice(i, 1);
          i--;
          heldLocks.push({ txId: w.txId, mode: w.mode });
          // Under PostgreSQL READ COMMITTED, resumed lock sees latest committed row
          w.resolve({ ...committedRoom });
        }
      }
    }

    return {
      async lockRoom(txId, mode, onWait) {
        if (conflictsWithHeld(txId, mode)) {
          if (onWait) onWait();
          return new Promise((resolve) => {
            waiters.push({ txId, mode, resolve });
          });
        }
        heldLocks.push({ txId, mode });
        return { ...committedRoom };
      },
      beginTx(txId) {
        const stagedLocations = new Map();
        let stagedRoomStatus = null;
        return {
          txId,
          stageLocation(userId, lat, lng) {
            stagedLocations.set(userId, { lat, lng });
          },
          closeRoomAndPurge() {
            stagedRoomStatus = "closed";
          },
          commit() {
            if (stagedRoomStatus === "closed") {
              committedRoom = { ...committedRoom, status: "closed" };
              // trg_purge_locations_on_room_close
              committedLocations.clear();
            }
            for (const [k, v] of stagedLocations.entries()) {
              committedLocations.set(k, v);
            }
            for (let i = heldLocks.length - 1; i >= 0; i--) {
              if (heldLocks[i].txId === txId) heldLocks.splice(i, 1);
            }
            tryWakeWaiters();
          },
          rollback() {
            for (let i = heldLocks.length - 1; i >= 0; i--) {
              if (heldLocks[i].txId === txId) heldLocks.splice(i, 1);
            }
            tryWakeWaiters();
          },
        };
      },
      getCommittedRoom() {
        return committedRoom;
      },
      getCommittedLocations() {
        return Array.from(committedLocations.values());
      },
    };
  }

  await t.test("Demonstrates Migration 8 bug: FOR KEY SHARE fails to block non-key UPDATE (FOR NO KEY UPDATE)", async () => {
    const sim = createLockSimulator();
    const txLoc = sim.beginTx("tx-loc");
    const txClose = sim.beginTx("tx-close");

    // 1. Location tx acquires FOR KEY SHARE and observes active room
    const roomSnap = await sim.lockRoom(txLoc.txId, "FOR_KEY_SHARE");
    assert.equal(roomSnap.status, "active");

    // 2. Non-key UPDATE rooms SET status='closed' acquires FOR NO KEY UPDATE -> DOES NOT BLOCK!
    let closeWaited = false;
    await sim.lockRoom(txClose.txId, "FOR_NO_KEY_UPDATE", () => {
      closeWaited = true;
    });
    assert.equal(closeWaited, false, "FOR KEY SHARE does NOT block FOR NO KEY UPDATE");

    // 3. Closure commits & purges BEFORE location tx commits -> location tx then commits orphaned row!
    txClose.closeRoomAndPurge();
    txClose.commit();
    txLoc.stageLocation("user-1", 12.97, 77.59);
    txLoc.commit();

    assert.equal(sim.getCommittedRoom().status, "closed");
    assert.equal(sim.getCommittedLocations().length, 1, "Write-skew leaves orphaned location in closed room");
  });

  await t.test("Scenario A (Simulated): Location write starts first (FOR SHARE); closure waits then purges all locations", async () => {
    const sim = createLockSimulator();
    const events = [];
    const txLoc = sim.beginTx("tx-loc");
    const txClose = sim.beginTx("tx-close");

    // 1. Location tx acquires FOR SHARE on active room
    const locRoom = await sim.lockRoom(txLoc.txId, "FOR_SHARE");
    assert.equal(locRoom.status, "active");
    events.push("loc_acquired_for_share");

    // 2. Closure attempts non-key UPDATE (FOR NO KEY UPDATE) and MUST wait
    let closeWaited = false;
    const closePromise = sim
      .lockRoom(txClose.txId, "FOR_NO_KEY_UPDATE", () => {
        closeWaited = true;
        events.push("close_waiting");
      })
      .then(() => {
        events.push("close_acquired_after_loc");
        txClose.closeRoomAndPurge();
        txClose.commit();
        events.push("close_committed");
      });

    await Promise.resolve();
    assert.equal(closeWaited, true, "Closure must block waiting on FOR SHARE");

    // 3. Location tx stages insert and commits, releasing FOR SHARE
    txLoc.stageLocation("user-1", 12.97, 77.59);
    txLoc.commit();
    events.push("loc_committed");

    await closePromise;

    assert.deepEqual(events, [
      "loc_acquired_for_share",
      "close_waiting",
      "loc_committed",
      "close_acquired_after_loc",
      "close_committed",
    ]);
    assert.equal(sim.getCommittedRoom().status, "closed");
    assert.deepEqual(sim.getCommittedLocations(), [], "No active location remains after closure commits");
  });

  await t.test("Scenario B (Simulated): Closure starts first (FOR UPDATE or FOR NO KEY UPDATE); location waits, sees closed, and fails", async () => {
    for (const closureLockMode of ["FOR_UPDATE", "FOR_NO_KEY_UPDATE"]) {
      const sim = createLockSimulator();
      const events = [];
      const txClose = sim.beginTx("tx-close");
      const txLoc = sim.beginTx("tx-loc");

      // 1. Closure acquires room lock first
      await sim.lockRoom(txClose.txId, closureLockMode);
      events.push(`close_acquired_${closureLockMode}`);

      // 2. Location write attempts FOR SHARE and MUST wait
      let locWaited = false;
      let locError = null;
      const locPromise = sim
        .lockRoom(txLoc.txId, "FOR_SHARE", () => {
          locWaited = true;
          events.push("loc_waiting");
        })
        .then((refetchedRoom) => {
          events.push("loc_resumed");
          if (refetchedRoom.status === "closed") {
            txLoc.rollback();
            throw new Error("RoomClosedError: This convoy room has concluded or been closed.");
          }
          txLoc.stageLocation("user-1", 12.97, 77.59);
          txLoc.commit();
        })
        .catch((err) => {
          locError = err;
        });

      await Promise.resolve();
      assert.equal(locWaited, true, `Location write must wait on ${closureLockMode}`);

      // 3. Closure marks closed, purges, and commits
      txClose.closeRoomAndPurge();
      txClose.commit();
      events.push("close_committed");

      await locPromise;

      assert.ok(locError && /RoomClosedError/.test(locError.message), "Location write must fail with RoomClosedError");
      assert.equal(sim.getCommittedRoom().status, "closed");
      assert.deepEqual(sim.getCommittedLocations(), [], "Zero locations inserted after closure");
      assert.deepEqual(events, [
        `close_acquired_${closureLockMode}`,
        "loc_waiting",
        "close_committed",
        "loc_resumed",
      ]);
    }
  });

  await t.test("Concurrent location writers (FOR SHARE + FOR SHARE) do not block each other", async () => {
    const sim = createLockSimulator();
    const txA = sim.beginTx("tx-driver-A");
    const txB = sim.beginTx("tx-driver-B");

    let bWaited = false;
    await sim.lockRoom(txA.txId, "FOR_SHARE");
    await sim.lockRoom(txB.txId, "FOR_SHARE", () => {
      bWaited = true;
    });

    assert.equal(bWaited, false, "Multiple drivers must acquire FOR SHARE concurrently without blocking");
    txA.stageLocation("driver-A", 12.97, 77.59);
    txB.stageLocation("driver-B", 12.98, 77.60);
    txA.commit();
    txB.commit();

    assert.equal(sim.getCommittedLocations().length, 2);
  });
});
