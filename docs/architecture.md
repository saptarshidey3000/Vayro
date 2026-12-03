# VAYRO — System Architecture Specification

> **Tagline:** MOVE AS ONE.  
> **Product Vision:** Real-time group driving and convoy coordination Progressive Web Application for car clubs, motorcycle groups, road trips, and travelling communities.

---

## 1. High-Level Architectural Overview

VAYRO is engineered as a mobile-first, high-performance Progressive Web Application designed to deliver real-time spatial awareness, group telemetry, and ultra-low latency voice communication in dynamic vehicular environments.

The architecture emphasizes:
- **Resilience under degraded connectivity:** Vehicles moving through intermittent cellular zones require local state persistence and optimistic UI synchronisation.
- **Strict Client/Server Separation:** Server-rendered shell layouts paired with isolated, client-side real-time pipelines.
- **Resource Efficiency:** Battery and CPU conservation through throttled GPS sampling and WebRTC audio stream management.

```
┌─────────────────────────────────────────────────────────────────┐
│                       Client Device (PWA)                       │
│                                                                 │
│  ┌─────────────────┐   ┌──────────────────┐   ┌──────────────┐  │
│  │ Next.js App     │   │ Zustand Client   │   │ MapLibre GL  │  │
│  │ Presentation    │   │ State & Session  │   │ Vector Canvas│  │
│  └────────┬────────┘   └────────┬─────────┘   └───────┬──────┘  │
│           │                     │                     │         │
│           ▼                     ▼                     │         │
│  ┌────────────────────────────────────────┐           │         │
│  │   Real-Time Telemetry & Audio Engine   │           │         │
│  └───────────────┬────────────────────┬───┘           │         │
└──────────────────┼────────────────────┼───────────────┼─────────┘
                   │                    │               │
         WebSocket │          WebRTC    │     HTTP      │
                   ▼                    ▼               ▼
┌──────────────────────────┐ ┌──────────────────┐ ┌───────────────┐
│      Supabase Cloud      │ │   LiveKit Cloud  │ │ Vector Tiles  │
│  - PostgreSQL + RLS      │ │  - Audio SFU     │ │  (Map Styles) │
│  - Realtime Presence     │ │  - WebRTC PTT    │ └───────────────┘
│  - Edge Functions        │ └──────────────────┘
└──────────────────────────┘
```

---

## 2. Directory & Modular Feature Structure

The codebase employs a feature-oriented modular architecture. Cross-cutting concerns reside in dedicated foundational libraries, while business domains are self-contained.

```
src/
├── app/                  # Next.js App Router (routes, layouts, error boundaries)
│   ├── layout.tsx        # Global HTML shell, PWA viewport, font configuration
│   ├── page.tsx          # Phase 01 architectural landing checkpoint
│   ├── globals.css       # Tailwind CSS v4 directives & design system tokens
│   ├── error.tsx         # Global client-side runtime exception boundary
│   ├── not-found.tsx     # Route fallback boundary
│   └── loading.tsx       # Telemetry loading fallback
│
├── components/           # Reusable UI presentation layer
│   ├── ui/               # shadcn/ui primitives (Button, Card, inputs)
│   ├── layout/           # App shells, mobile navigation, convoy status dock
│   └── shared/           # Cross-feature widgets (battery, compass, signal indicator)
│
├── features/             # Business domain vertical slices
│   ├── authentication/   # Anonymous guest onboarding, callsigns, avatars
│   ├── rooms/            # Room creation, code generation, member role assignments
│   ├── location/         # GPS tracking, distance-to-lead calculation, heading
│   ├── communication/    # Push-to-Talk (PTT), LiveKit audio room integration
│   └── safety/           # Separation warning algorithms, SOS broadcast
│
├── hooks/                # Reusable client-side React hooks (orientation, network)
├── lib/                  # Foundational wrappers & SDK initializations
│   ├── utils/            # Styling utilities (cn)
│   ├── supabase/         # Supabase client & query builders
│   ├── livekit/          # LiveKit client & room connection manager
│   └── map/              # MapLibre GL JS configuration & camera controller
│
├── stores/               # Zustand client-side application state
├── services/             # Stateless domain services & API consumers
├── types/                # Domain types & strict TypeScript contracts
├── constants/            # Configuration constants, environment schemas
└── styles/               # Design system tokens & typography definitions

public/                   # Static assets, PWA icons, manifest
docs/                     # Architecture, standards, roadmap, and design documentation
supabase/                 # Database migrations and edge functions
```

---

## 3. Rendering Strategy & Boundaries

### 3.1 Server Components (RSC) by Default
- All pages, layouts, and informational structures are rendered as Server Components.
- RSC renders static markup with zero client-side JavaScript overhead, ensuring fast initial page loads even on constrained mobile hardware.

### 3.2 Client Components (`"use client"`) Only When Required
Client boundaries are placed strictly where browser APIs and interaction are required:
- **Geolocation API:** Continuous GPS watchPosition listeners.
- **WebRTC / MediaStream:** Microphone capture, audio track playback.
- **Interactive Map:** WebGL context management via MapLibre GL JS.
- **Push-to-Talk Controls:** Touch events (`touchstart`, `touchend`, pointer events).
- **Zustand & Realtime Subscriptions:** Transient client state synchronization.

---

## 4. Backend & Realtime Architecture (Supabase)

*Phases 05 & 06 (Implemented)*

- **PostgreSQL Database:**
  - `rooms`: Convoy rooms, unique codes (`VY-XXXXXX`), host identity, capacity limits, lifecycle status (`active`, `closed`).
  - `room_members`: Active convoy participants, guest ID, callsign, vehicle metadata, formation role (`lead`, `tail`, `member`), readiness state (`ready`, `not_ready`).
- **Security & Authorization Model:**
  - Tables are strictly read-only for clients via PostgREST (`INSERT`, `UPDATE`, `DELETE` revoked from `authenticated`, `anon`, and `PUBLIC`).
  - Row Level Security (RLS) policies prevent unauthorized row visibility using non-recursive helper `get_auth_user_room_ids()`.
  - All state mutations are handled exclusively by atomic `SECURITY DEFINER` stored procedures.
  - Role tampering is prevented by `SECURITY INVOKER` trigger `guard_member_role_changes()` with dual caller checks.
- **Supabase Realtime Synchronization (Phase 06 & 06.1):**
  - **RLS-Gated Replication (`postgres_changes`):** Only `public.rooms` is published (`REPLICA IDENTITY DEFAULT`), and clients subscribe exclusively to `UPDATE` events filtered by `id=eq.${roomId}`. `public.room_members` is excluded from Realtime publication so `DELETE` events and member PII are never exposed over WebSockets.
  - **Atomic Sync Triggers:** Membership mutations on `room_members` atomically increment `rooms.sync_version` and `rooms.last_event_type` within the same transaction, ensuring removed members immediately fail `SELECT` RLS checks at delivery time.
  - **Authoritative Reconciliation:** Incoming events act as untrusted signaling triggers, causing the client to reconcile authoritative state from PostgreSQL with a 150ms debounce window and monotonic `sync_version` check.
  - **Reconnection & Catch-Up:** Automatic recovery upon network restoration (`online`/`offline`) and mobile screen sleep (`visibilitychange`), while immediately revoking subscriptions if a member is removed.
  - **Cross-Room Isolation:** Server-side primary-key filters (`id=eq.${roomId}`), RLS enforcement (`get_auth_user_room_ids()`), and client-side room ID validation guarantee zero cross-room data leakage.

---

## 5. Realtime & Telemetry Architecture (Phase 07 Implemented)

*Phase 07 (Implemented)*

1. **Consent-First Geolocation Engine (`src/features/location/`):**
   - Explicitly gated by user consent (`LocationPermissionCard`) using `navigator.geolocation.watchPosition()`.
   - Throttles network writes (`minIntervalMs: 3500`, `minDistanceMeters: 5`, `heartbeatIntervalMs: 20000`) and rejects inaccurate (`> 150 m`) or stale (`> 60 s`) fixes.
   - Tracks missing speed/heading honestly as unavailable (`--`) and categorizes freshness (`FRESH <= 15s`, `DELAYED <= 45s`, `STALE > 45s`).
2. **Secure Location Persistence & Sync:**
   - Stored exclusively as latest-known state in `public.member_locations` (zero history), written only via `upsert_member_location_atomic` and scrubbed via `clear_member_location_atomic` (both deriving `auth.uid()` server-side).
   - Synchronized over an isolated RLS-gated `INSERT`/`UPDATE` Realtime channel (`LocationChannelManager`) separate from room control signals.

---

## 6. Map Architecture (MapLibre GL JS — Phase 07 Implemented)

- **Technology:** `maplibre-gl` dynamically loaded inside client components (`ConvoyMap`).
- **Configurable Dark Styling:** Uses `NEXT_PUBLIC_MAP_STYLE_URL` when provided, with a built-in `#0B1219` dark canvas fallback when unset.
- **Convoy Spatial View (`/room/[code]/map`):**
  - XSS-safe interactive vehicle markers with role/freshness styling and optional heading chevron.
  - One-time initial bounds fit leaving pan/zoom control strictly with the driver.
  - Mobile-first bottom panel displaying sharing counts, Haversine straight-line distances, and selected vehicle telemetry.

---

## 7. Voice Communication Architecture (LiveKit / WebRTC — Phase 08 / 08.1 Hardened)

*Phase 08 / 08.1 (Implemented)*

- **Technology:** LiveKit WebRTC SFU (`livekit-client`, `livekit-server-sdk`), audio-only (`TrackSource.MICROPHONE`).
- **Topology:** Opaque per-convoy LiveKit rooms (`vayro-convoy-<room_uuid>`) with server-derived participant identities (`<room_uuid>:<auth_uid>`).
- **Trusted Backend & Single-Speaker Floor:**
  - `/api/radio/token` issues 5-minute (`300s`) read-only tokens (`canPublish: false`) after Supabase auth + `verify_convoy_radio_access`.
  - `/api/radio/floor` arbitrates a single active speaker per room via PostgreSQL `public.radio_floor_leases` (`FOR UPDATE` + 30s fenced lease) and dynamically toggles `RoomServiceClient.updateParticipant` microphone permissions (revoking or forcibly disconnecting expired prior speakers before granting new ones, and disconnecting removed users on renewal failure).
  - `/api/radio/revoke` verifies PostgreSQL state (`verify_radio_host_revoke`, `verify_radio_self_leave_revocation`, `get_active_radio_roster`) to disconnect removed/departing members (`revokeTokenTs`), delete closed LiveKit rooms, and reconcile active LiveKit participants against `room_members`.
- **Push-to-Talk UI (`src/features/communication/`):** Explicit mic disclosure before `getUserMedia`, Web Audio chirp + haptic feedback, autoplay unlock (`room.startAudio()`), and immediate `keepalive` release on `pointerup`/`pointercancel`/`blur`/`pagehide`/`visibilitychange`/unmount.

---

## 8. Implementation Status Summary

| Architectural Component | Status | Target Phase |
| :--- | :--- | :--- |
| Next.js App Router Shell & Types | **Implemented** | Phase 01 |
| Design Tokens & CSS Variables | **Implemented** | Phase 01 |
| shadcn/ui Foundation & Button/Card | **Implemented** | Phase 01 |
| Modular Folder Structure & Types | **Implemented** | Phase 01 |
| Environment Variable Schema | **Implemented** | Phase 01 |
| Design System & UI Components | **Implemented** | Phase 02 |
| Anonymous Guest Onboarding | **Implemented** | Phase 03 |
| Room Creation & Joining | **Implemented** | Phase 04 |
| Supabase Backend & RLS | **Implemented** | Phase 05 |
| Realtime Group Synchronization | **Implemented** | Phase 06 / 06.1 |
| MapLibre GL JS Convoy Map & Location Audit | **Implemented** | Phase 07 / 07.1 / 07.1.1 |
| LiveKit Push-to-Talk Voice & Radio Audit | **Implemented** | Phase 08 / 08.1 |
| Service Worker PWA Installation | Planned | Phase 09 |
