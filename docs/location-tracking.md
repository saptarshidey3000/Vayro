# VAYRO — Live Location Tracking & Convoy Maps (Phase 07)

> **Product:** VAYRO — MOVE AS ONE.  
> **Phase:** 07 of 12 — Live Location Tracking & Convoy Maps  
> **Stack:** Browser Geolocation API, Supabase PostgreSQL (`member_locations`), RLS-Gated Realtime, MapLibre GL JS

---

## 1. Architecture Overview

Phase 07 introduces live convoy spatial awareness via `/room/[code]/map`, implemented modularly inside `src/features/location/`:

- **Consent-First Location Engine (`use-convoy-location.ts`):** Uses `navigator.geolocation.watchPosition()` only after explicit driver consent, never on mount or page render.
- **Throttled Transmission Gate (`utils/geo.ts`):** Filters invalid coordinates, stale cached fixes, inaccurate readings (`> 150 m`), rapid bursts (`< 3500 ms`), and stationary jitter (`< 5 m`, with a `20 s` heartbeat refresh).
- **Secure Latest-Position Storage (`member_locations`):** Stores strictly the single latest position per active `(room_id, user_id)`—no location history table or log.
- **RLS-Gated Realtime Channel (`LocationChannelManager`):** Subscribes exclusively to `INSERT` and `UPDATE` events on `public.member_locations` filtered by `room_id`.
- **MapLibre GL JS Canvas (`ConvoyMap`):** Dark automotive map canvas with vehicle markers, initial bounding-box fit, free user pan/zoom, Haversine straight-line distance readouts, and explicit freshness tiers.

---

## 2. Location Permission Flow & State Machine

Location sharing never starts automatically. Before invoking `navigator.geolocation.watchPosition()`, `LocationPermissionCard` discloses:
1. Why VAYRO needs GPS access (live vehicle position, speed, heading).
2. Who receives it (active members of the current convoy room only).
3. How to stop it (one-tap **Stop Sharing**, which clears the watcher and scrubs server coordinates).

### Permission & Sensor States (`LocationPermissionState`):
- `NOT_ENABLED`: User has not yet started sharing.
- `REQUESTING_PERMISSION`: Browser prompt/GPS acquisition pending.
- `SHARING`: Active foreground watchPosition transmitting valid fixes.
- `PERMISSION_DENIED`: User denied or revoked browser location permission.
- `GPS_UNAVAILABLE`: Device GPS unavailable or timed out before acquiring a fix.
- `NETWORK_UNAVAILABLE`: Device offline; last valid coordinates stay visible while freshness ages to `DELAYED`/`STALE`.
- `PAUSED`: Browser tab hidden / screen asleep.
- `STOPPED`: User explicitly stopped sharing or left/closed room.
- `ERROR`: Sensor or initialization error.

---

## 3. Selected Transport Strategy & Security Model

### Decision: Dedicated `public.member_locations` Table + `SECURITY DEFINER` RPCs + RLS-Gated `INSERT`/`UPDATE` Realtime

We selected a dedicated latest-state PostgreSQL table (`public.member_locations`) backed by atomic RPCs (`upsert_member_location_atomic`, `clear_member_location_atomic`) and `INSERT`/`UPDATE`-only Supabase Postgres Changes over unverified Broadcast channels:

1. **No Direct Client Table Writes:** `INSERT`, `UPDATE`, `DELETE`, `TRUNCATE`, `REFERENCES`, and `TRIGGER` are revoked from `authenticated`, `anon`, and `PUBLIC`.
2. **Server-Derived Ownership:** `upsert_member_location_atomic` derives `user_id` strictly from `auth.uid()`, looks up `(member_id, guest_id)` in `public.room_members`, and rejects non-members and closed rooms.
3. **Zero Location History:** `UNIQUE (room_id, user_id)` enforces one live row per active member.
4. **No `DELETE` Event Reliance:** Stopping sharing runs `clear_member_location_atomic`, setting `is_sharing = false` and scrubbing `latitude`, `longitude`, `accuracy`, `heading`, and `speed` to `NULL`. This emits an **RLS-verified `UPDATE` event** so authorized members remove the marker cleanly without subscribing to `DELETE` events.
5. **Cascade Cleanup & Closure Purge:**
   - Composite FK `FOREIGN KEY (room_id, user_id) REFERENCES public.room_members(room_id, user_id) ON DELETE CASCADE` removes location rows atomically when a member leaves or is kicked.
   - Trigger `trg_purge_locations_on_room_close` deletes all room locations when `rooms.status` becomes `'closed'`.
6. **Strict `SELECT` RLS:**
   ```sql
   room_id IN (SELECT public.get_auth_user_room_ids())
   AND EXISTS (SELECT 1 FROM public.rooms r WHERE r.id = room_id AND r.status = 'active')
   ```
   Non-members, members of other rooms, removed members, and closed rooms receive 0 rows and 0 Realtime events.

---

## 4. Database Schema & Migration

Applied via [supabase/migrations/20261129000007_member_locations.sql](file:///c:/Users/sapta/OneDrive/Desktop/Project/Vayro/supabase/migrations/20261129000007_member_locations.sql):
- Table `public.member_locations` with WGS84 range, accuracy (`0..5000 m`), heading (`0..360°`), and speed (`0..150 m/s`) check constraints.
- RPCs `upsert_member_location_atomic` (validates NaN/Infinity/bounds) and `clear_member_location_atomic`.
- Publication registration in `supabase_realtime` with `REPLICA IDENTITY DEFAULT`.

---

## 5. Update Frequency, Throttling & Freshness

Configurable in [src/features/location/config/location-config.ts](file:///c:/Users/sapta/OneDrive/Desktop/Project/Vayro/src/features/location/config/location-config.ts):

| Setting | Default | Purpose |
| :--- | :--- | :--- |
| `minIntervalMs` | `3500 ms` | Caps transmissions to ~once every 3.5 seconds |
| `minDistanceMeters` | `5 m` | Suppresses stationary GPS jitter writes |
| `heartbeatIntervalMs` | `20000 ms` | Refreshes freshness timestamp when parked |
| `maxAcceptableAccuracyMeters` | `150 m` | Filters noisy coarse location fixes |
| `maxAgeRejectionMs` | `60000 ms` | Ignores stale OS cached readings |
| `freshThresholdMs` | `15000 ms` | `<= 15s`: `FRESH` |
| `delayedThresholdMs` | `45000 ms` | `15s–45s`: `DELAYED`, `> 45s`: `STALE` |

- Missing speed or heading values are rendered strictly as `"--"`, never `0 km/h` or `0°`.
- Straight-line geographic distances are computed using the Haversine formula ($R = 6371000\text{ m}$).

---

## 6. MapLibre Configuration & Tile Provider Setup

VAYRO integrates `maplibre-gl` dynamically on the client ([convoy-map.tsx](file:///c:/Users/sapta/OneDrive/Desktop/Project/Vayro/src/features/location/components/convoy-map.tsx)).

### Environment Variable:
```env
NEXT_PUBLIC_MAP_STYLE_URL=
```

### Tile Provider Policy & Fallback Behavior:
- Standard OpenStreetMap raster tiles are **not** hardcoded in order to respect OSM tile usage policies.
- **When `NEXT_PUBLIC_MAP_STYLE_URL` is unset:** VAYRO renders a built-in `#0B1219` dark MapLibre canvas with a subtle telemetry grid overlay so vehicle markers, pan/zoom, and Haversine distances work without unauthorized requests or API key errors.
- **When configured:** Provide any MapLibre Style JSON v8 URL, for example:
  - **MapTiler** (Free tier: 100,000 map loads/month, non-commercial/dev attribution required): `https://api.maptiler.com/maps/streets-v2-dark/style.json?key=YOUR_KEY`
  - **Protomaps / Self-hosted PMTiles style JSON**
  - **CARTO Dark Matter GL Style** (subject to CARTO's free-tier/non-commercial terms & attribution)
- Attribution controls (`compact: true`) are preserved on the map canvas.
- **Same-Origin Web Worker & Preload:** `public/maplibre-gl-worker.mjs` is registered via `maplibregl.setWorkerUrl("/maplibre-gl-worker.mjs")` alongside `maplibregl.prewarm()`, origin `<link rel="preconnect">`, and `sessionStorage` per-room viewport caching (`vayro_map_vp:<CODE>`) to accelerate initial render and reveal an animated radar loader until map styles arrive.
- **Driver HUD & Layer Presets:** When `NEXT_PUBLIC_MAP_STYLE_URL` points to a valid MapTiler `style.json?key=...` endpoint, the floating layer switcher offers **Night**, **Streets**, and **Satellite** presets reusing the configured key. Non-MapTiler URLs or unset configs omit layer presets cleanly.

---

## 7. Known Browser & PWA Background Limitations

- **No Native Background GPS:** Standard web browsers and PWAs suspend `navigator.geolocation.watchPosition()` callbacks and throttle timers when the browser tab is backgrounded, minimized, or when the smartphone screen locks.
- VAYRO detects `visibilitychange` (`hidden`) -> transitions status to `PAUSED`, and reconciles locations automatically when the tab returns to `visible`.
- Drivers requiring continuous tracking should keep their device mounted and screen awake in the foreground during active convoys.

---

## 8. Manual Live Testing Instructions

1. Run Migration 7 (`20261129000007_member_locations.sql`) in the Supabase Dashboard SQL Editor.
2. Optionally set `NEXT_PUBLIC_MAP_STYLE_URL` in `.env.local` with your dark MapLibre style JSON URL and restart Next.js.
3. Open two separate authenticated browser sessions/devices (e.g., Desktop + Smartphone on HTTPS/localhost):
   - Create a room on Device A and open `/room/[code]/map`.
   - Join the room on Device B and open `/room/[code]/map`.
   - Tap **Start Location Sharing** -> **Start Location Sharing** in the consent modal on both devices.
   - Verify markers appear automatically, distances calculate accurately, tapping a marker updates `MemberLocationCard`, and tapping **Stop Sharing** removes the marker cleanly across devices.
