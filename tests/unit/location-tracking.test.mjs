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
