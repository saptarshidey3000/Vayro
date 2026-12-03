# VAYRO — Development Roadmap

> **Product:** VAYRO  
> **Tagline:** MOVE AS ONE.  
> **Description:** Real-time group driving and convoy coordination Progressive Web Application.

---

## Roadmap Overview

| Phase | Title | Status | Primary Focus |
| :--- | :--- | :--- | :--- |
| **Phase 01** | **Project Foundation** | **Completed** | Architecture, dependencies, engineering standards, design tokens, verification. |
| **Phase 02** | **Design System & UI Foundation** | **Completed** | Design tokens, core UI kit, mobile-first touch controls, specialized VAYRO primitives, showcase. |
| **Phase 03** | **Welcome Screen & Guest Onboarding** | **Completed** | Frictionless entry, callsign selection, avatar colors, guest profile store, radar visual. |
| **Phase 04** | **Room Creation & Joining** | **Completed** | 6-character room codes, shareable invites, room lobbies, member role management. |
| **Phase 05** | **Supabase Integration** | **Completed** | PostgreSQL schema, Row Level Security policies, database migrations, atomic RPCs. |
| **Phase 06** | **Live Group Synchronization** | **Completed** | RLS-gated `rooms` sync signals, monotonic revisions, reconnection & reconciliation. |
| **Phase 07** | **Live Location Tracking & Maps** | **Completed** | Consent-first Geolocation, MapLibre GL JS vector maps, Phase 07.1 security & cleanup hardening. |
| **Phase 08** | **Push-to-Talk Communication** | **Completed** | LiveKit WebRTC audio rooms, DB-backed single-speaker floor leases, PTT controls & speaker HUD. |
| **Phase 09** | **PWA Implementation** | Pending | Web App Manifest, Service Worker caching, offline shell, home screen installation. |
| **Phase 10** | **Integration & Optimization** | Pending | Battery conservation, low-bandwidth resilience, orientation-aware automotive UI. |
| **Phase 11** | **Security & Testing** | Pending | RLS security audit, end-to-end integration tests, mobile browser QA matrix. |
| **Phase 12** | **Deployment** | Pending | Production Vercel pipeline, custom domain, CDN caching, performance benchmarks. |

---

## Detailed Phase Breakdown

### Phase 01: Project Foundation (Completed)
- [x] Workspace inspection and Next.js App Router initialization.
- [x] Strict TypeScript configuration with `@/*` root mapping.
- [x] Tailwind CSS v4 and CSS variables design system integration.
- [x] Reusable shadcn/ui foundation (`cn` utility, `Button`, `Card`).
- [x] Core state libraries (`zustand`, `@tanstack/react-query`, `lucide-react`).
- [x] Feature-oriented directory structure (`src/features`, `src/lib`, `src/types`, `docs`).
- [x] Environment variable architecture (`.env.example`, `env.ts`).
- [x] Global error boundary, 404 handler, and loading telemetry states.
- [x] Comprehensive architectural and engineering standards documentation.
- [x] Clean TypeScript, ESLint, and Next.js production build verification.

### Phase 02: Design System and UI Foundation (Completed)
- [x] Official dark automotive palette, semantic tokens, and CSS custom properties.
- [x] Spacing, geometry, and curvature tokens (4px scale, 8–20px radii).
- [x] Complete reusable UI component kit (Buttons, Inputs, Surfaces, Feedback, Navigation, Identity).
- [x] 10 Specialized VAYRO automotive visual primitives (`VayroLogo`, `PTTButtonVisual`, `DistanceDisplay`, `SpeedDisplay`, etc.).
- [x] Mobile-first touch-friendly controls (44–48px targets, safe-area insets).
- [x] Tabular numerals and high-contrast glanceable telemetry.
- [x] Comprehensive developer showcase at `/dev/design-system`.
- [x] Strict TypeScript, ESLint, and production build verification.

### Phase 03: Welcome Screen and Guest Onboarding (Completed)
- [x] Zero-friction guest access without mandatory registration or passwords.
- [x] Official VAYRO Welcome Screen (`/`) with brand header, automotive radar visual, and CTAs.
- [x] ConvoyRadarVisual component (100% SVG/CSS radar display with 3 vehicle telemetry nodes).
- [x] Dedicated Guest Onboarding route (`/onboarding`) supporting `?intent=create` and `?intent=join`.
- [x] Driver callsign input with real-time length, trimming, and validation.
- [x] Tactile vehicle class selector (Car, Motorcycle, Other) with custom icons.
- [x] Optional vehicle name / label input.
- [x] Client-side guest profile store (Zustand) with isolated browser storage abstraction (`guestStorage`).
- [x] Post-onboarding next-step completion view with seamless Phase 04 transition boundary.
- [x] Strict TypeScript, ESLint, and Next.js production build verification.

### Phase 04: Room Creation and Joining (Completed)
- [x] Room domain model & room-code utility (`VY-XXXXXX` unambiguous alphabet).
- [x] Decoupled repository contract (`IRoomRepository`) and local implementation (`LocalRoomRepository`).
- [x] Create Room screen (`/create-room`) with convoy type selection, size limits, and host assignment.
- [x] Join Room screen (`/join-room`) with auto-normalizing code input and locally active room scanner.
- [x] Convoy Lobby screen (`/room/[code]`) with readiness HUD, invitation sharing, and formation roster.
- [x] Tactile readiness toggling and automatic host transfer / closure on member departure.
- [x] Host management controls: convoy settings, role assignment (`LEAD`, `TAIL`, `CREW`), member kicking.
- [x] Seamless onboarding flow integration: returning guests bypass onboarding; completed onboarding advances to target room intent.
- [x] Strict TypeScript, ESLint, and Next.js production build verification.

### Phase 05: Supabase Integration (Completed)
- [x] Official Supabase client integration layer (`@supabase/ssr` & `@supabase/supabase-js`).
- [x] Anonymous authentication (`getOrCreateAnonymousSession`) establishing real backend identity without passwords.
- [x] Version-controlled PostgreSQL migrations (`supabase/migrations/20261129000001_create_rooms_and_members.sql`).
- [x] Non-recursive Row Level Security (RLS) policies protecting private rooms and member rosters.
- [x] Atomic stored procedures / RPCs: `create_room_with_host`, `join_room_atomic`, `leave_room_atomic`, `update_room_settings`, `update_member_readiness_atomic`, `update_member_role_atomic`, `remove_member_atomic`, `get_room_by_code_public`.
- [x] `SupabaseRoomRepository` implementing `IRoomRepository` with automated room code collision retries and type mappers.
- [x] Composite room service automatically activating Supabase when credentials exist with strict, zero-silent-fallback error surfacing.
- [x] Connected all room screens (`/create-room`, `/join-room`, `/room/[code]`) with dynamic cloud/local badges and manual roster sync.
- [x] Comprehensive setup documentation in `docs/supabase-setup.md`.
- [x] Strict TypeScript, ESLint, unit tests, and production build verification.

### Phase 06: Realtime Room Synchronization (Completed)
- [x] Supabase Realtime integration via `postgres_changes` on `rooms` and `room_members` tables.
- [x] Realtime publication migration (`supabase/migrations/20261129000005_realtime_publication.sql`) with `REPLICA IDENTITY FULL`.
- [x] Defense-in-depth: table privileges remain strictly revoked (`SELECT` only); events treated as untrusted signaling triggers.
- [x] Authoritative state reconciliation debounced at 150ms to handle event bursts without database spam.
- [x] Cross-room isolation: strict room-level server and client-side event filtering.
- [x] Reconnection & recovery: automated re-sync upon network `online` and mobile sleep wake-up (`visibilitychange`).
- [x] Realtime connection state machine (`CONNECTED`, `CONNECTING`, `RECONNECTING`, `DISCONNECTED`, `ERROR`).
- [x] Compact, mobile-first `RealtimeStatusPill` indicator badge in Convoy Lobby header.
- [x] Automated closed room view and dismissal detection.
- [x] Manual "Sync Roster" fallback button preserved.
- [x] Full unit test suite (46 tests), TypeScript check, ESLint check, and Next.js production build verified.

### Phase 07: Live Location Tracking and Maps (Completed)
- [x] Consent-first browser Geolocation API integration (`navigator.geolocation.watchPosition`) with 9 explicit permission/sensor states.
- [x] Adaptive location filtering (`utils/geo.ts`): 3.5s minimum interval, 5m movement threshold, 20s stationary heartbeat, accuracy/stale rejection, and Haversine straight-line distance calculations.
- [x] Secure `public.member_locations` PostgreSQL schema (`supabase/migrations/20261129000007_member_locations.sql`) storing latest position only (zero trip history), composite FK cascade delete on member leave/kick, and automatic room closure purge.
- [x] Strictly derived server-side `auth.uid()` RPCs (`upsert_member_location_atomic`, `clear_member_location_atomic`) and RLS-gated `INSERT`/`UPDATE` Realtime sync (no `DELETE` event reliance).
- [x] MapLibre GL JS integration (`ConvoyMap`) with dark `#0B1219` automotive fallback canvas, configurable `NEXT_PUBLIC_MAP_STYLE_URL`, XSS-safe markers, one-time initial bounds fit, and 44–48px touch controls.
- [x] Dedicated `/room/[code]/map` experience (`ConvoyMapView`) with mobile-first bottom telemetry panel, `LocationStatusIndicator`, `MemberLocationCard`, and lobby navigation bridge.
- [x] Freshness categorization (`FRESH`, `DELAYED`, `STALE`, `UNAVAILABLE`) distinct from Realtime connection status.
- [x] Automated unit, security, lifecycle, and static verification suite (`location-tracking.test.mjs`) + TypeScript, ESLint, and Next.js production build verified.
- [x] **Phase 07.1 & 07.1.1 Security, Cleanup & Concurrency Audits:** Migrations `000008`–`000009` (`room_kicked_users` rejoin block, terminal room closure, `FOR SHARE` room-row lock preventing closure write-skew, stale/out-of-order GPS rejection), `useConvoyLocation` stale-async & sign-out/unmount guards, and active-member location reconciliation.

### Phase 08: Push-to-Talk Communication (Completed)
- [x] Trusted Next.js Route Handlers (`/api/radio/token`, `/api/radio/floor`, `/api/radio/revoke`) verifying Supabase user identity and active room membership without exposing LiveKit secrets.
- [x] PostgreSQL atomic speaking-floor lease (`supabase/migrations/20261129000010_radio_speaking_floor.sql`) enforcing one speaker at a time with `FOR UPDATE` locking, fenced `lease_id` renewal/release, and cleanup triggers on member deletion/room closure.
- [x] Dynamic LiveKit `RoomServiceClient.updateParticipant` permission switching (revoking expired prior speakers before granting new ones; clients join with `canPublish: false`).
- [x] Tactile mobile-first `PushToTalkButton`, explicit microphone consent disclosure, autoplay audio unlock (`room.startAudio()`), `CrewRadioView` (`/room/[code]/radio`), Lobby integration, and Convoy Map Crew Radio drawer.
- [x] Automated unit, mocked LiveKit/concurrency, and static security verification suite (`crew-radio.test.mjs`) + TypeScript, ESLint, and Next.js production build verified.
- [x] **Phase 08.1 Security, Revocation & Lifecycle Audit:** Migration `000011` (`verify_radio_host_revoke`, `verify_radio_self_leave_revocation`, `get_active_radio_roster`, kicked-member renewal checks), `revokeTokenTs` + 5-minute LiveKit JWT TTL, voluntary leave / last-member LiveKit cleanup, server roster drift reconciliation (`reconcile_room`), fallback disconnect when permission revocation fails, `keepalive: true` + `pagehide` release, and uninterrupted token refresh while holding PTT.

### Phase 09: PWA Implementation
- Web App Manifest configuration with standalone display mode.
- Service worker registration for asset caching and offline fallback.
- Apple touch icons and mobile launch splash screens.
- In-app install banner with instructions for iOS and Android.

### Phase 10: Integration and Optimization
- Automotive landscape mode optimization (car dashboard mount layout).
- GPS and battery drain mitigation (distance-based adaptive updates).
- Network reconnect strategies for intermittent highway coverage.

### Phase 11: Security and Testing
- Security audit of API keys, RLS policies, and environment boundaries.
- Unit testing for spatial math and distance calculations.
- Cross-device QA testing on iOS Safari and Android Chrome.

### Phase 12: Deployment
- Production deployment on Vercel with preview environments.
- Edge caching and vector tile CDN configuration.
- Final performance, accessibility, and Lighthouse auditing.
