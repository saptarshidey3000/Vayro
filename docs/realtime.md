# VAYRO — Realtime Room Synchronization (Phase 06 / 06.1)

> **Product:** VAYRO — MOVE AS ONE.  
> **Phase:** 06 & 06.1 — Hardened Realtime Room Synchronization  
> **Architecture:** Supabase Realtime (`postgres_changes` on `public.rooms` `UPDATE` only), Atomic DB Sync Triggers, Strict `SELECT` RLS Enforcement, Authoritative State Reconciliation

---

## 1. Overview

Phase 06 & 06.1 establish secure, real-time synchronization across devices in VAYRO. When any convoy event occurs—a member joins, leaves, is removed by the host, toggles readiness, has their formation role changed, host transfers, or when the host closes the convoy—all connected authorized devices in the convoy receive instant live updates without requiring manual page refreshes.

---

## 2. Chosen Realtime Architecture & Security Decision

### Why `public.rooms` `UPDATE`-Only Replication + Atomic Triggers?

During the Phase 06.1 security audit, subscribing directly to `room_members` (`event: "*"`, including `DELETE` with `REPLICA IDENTITY FULL`) was identified as unsafe and unreliable because:
1. **Supabase Postgres Changes does NOT apply `SELECT` RLS policies to `DELETE` events** (since the deleted row no longer exists at evaluation time).
2. **Column filters (e.g., `room_id=eq.<id>`) are not reliably supported for `DELETE` events** in Postgres Changes.
3. Publishing `room_members` streams member metadata (`display_name`, `callsign`, `vehicle_label`, `user_id`, `guest_id`) over WebSockets rather than minimal room-level signals.

### Hardened Event Strategy (Migration 6):

1. **Remove `public.room_members` from `supabase_realtime`:**
   - Only `public.rooms` remains in the `supabase_realtime` publication.
   - Both `public.rooms` and `public.room_members` use `REPLICA IDENTITY DEFAULT`.
2. **Database-Originated Sync Signals:**
   - `public.rooms` tracks `sync_version` (`BIGINT`) and `last_event_type` (`TEXT`).
   - An atomic `AFTER INSERT OR UPDATE OR DELETE` trigger (`notify_room_membership_change()`) on `public.room_members` updates `public.rooms` in the **same transaction** as any membership change.
   - A `BEFORE UPDATE` trigger (`prepare_room_sync_update()`) on `public.rooms` monotonically increments `sync_version` and classifies room updates (`room_closed`, `host_changed`, `room_updated`).
3. **RLS-Gated `UPDATE`-Only Subscription:**
   - Clients subscribe **exclusively** to `event: "UPDATE"` on `public.rooms` with primary-key filter `filter: id=eq.${roomId}`.
   - Supabase Realtime evaluates `"Members can view their room"` (`id IN (SELECT public.get_auth_user_room_ids())`) before delivering any `UPDATE` payload.
   - Because `DELETE` from `room_members` commits in the same transaction before `rooms` `UPDATE` is delivered, a **removed or departed member** immediately fails the `SELECT` RLS check and **cannot receive further protected room updates**.
4. **Authoritative Reconciliation:**
   - Incoming `rooms` `UPDATE` events act strictly as untrusted signaling triggers.
   - Clients execute a debounced (150ms) authoritative fetch (`getRoomByCode` + `getRoomMembers`) and verify monotonic `syncVersion` to discard stale events.
   - Zero client-broadcast publishing is used.

---

## 3. Database Replication & Migrations 5–6

- [supabase/migrations/20261129000005_realtime_publication.sql](file:///c:/Users/sapta/OneDrive/Desktop/Project/Vayro/supabase/migrations/20261129000005_realtime_publication.sql): Initial Realtime publication setup.
- [supabase/migrations/20261129000006_realtime_security_hardening.sql](file:///c:/Users/sapta/OneDrive/Desktop/Project/Vayro/supabase/migrations/20261129000006_realtime_security_hardening.sql):
  - Drops `public.room_members` from `supabase_realtime`.
  - Restores `REPLICA IDENTITY DEFAULT` on `rooms` and `room_members`.
  - Adds `sync_version` and `last_event_type` to `public.rooms`.
  - Installs `prepare_room_sync_update()` and `notify_room_membership_change()` triggers.
  - Revokes execute privileges on trigger functions from `PUBLIC`, `anon`, and `authenticated`.

---

## 4. Realtime Event Contracts

Incoming `rooms` `UPDATE` payloads are parsed and sanitized by [event-parser.ts](file:///c:/Users/sapta/OneDrive/Desktop/Project/Vayro/src/features/rooms/realtime/event-parser.ts). Any non-`rooms` or non-`UPDATE` payload (including any `DELETE`) is discarded immediately.

| Event Type | Originating Database Mutation | Resulting `rooms.last_event_type` |
| :--- | :--- | :--- |
| `room_created` | `create_room_with_host` | `room_created` |
| `room_updated` | `update_room_settings` | `room_updated` |
| `room_closed` | `update_room_settings` / `leave_room_atomic` (last member) | `room_closed` |
| `member_joined` | `join_room_atomic` | `member_joined` |
| `member_left` | `leave_room_atomic` / `remove_member_atomic` | `member_left` |
| `member_readiness_changed` | `update_member_readiness_atomic` | `member_readiness_changed` |
| `member_role_changed` | `update_member_role_atomic` | `member_role_changed` |
| `host_changed` | `leave_room_atomic` (host departure) / role update | `host_changed` |

### Cross-Room Isolation & Removed-Member Access Control:
- Server-side filter `id=eq.${roomId}` + RLS `SELECT` policy (`get_auth_user_room_ids()`) prevents non-members and members of other rooms from receiving any updates.
- Client parser verifies `rowId === expectedRoomId` and monotonic `syncVersion`.
- `useRoomRealtime` is gated on `Boolean(room?.id) && Boolean(currentMember) && !isRemoved && room?.status !== "closed"`.
- If a previously joined member is missing from the roster on reconciliation (`isRemoved = true`), the channel is immediately unsubscribed, auto-rejoin is blocked, and an **Access Revoked** screen is displayed.

---

## 5. Connection Lifecycle & Resilience

### Status State Machine:
- `CONNECTING`: Establishing WebSocket connection to Supabase Realtime.
- `CONNECTED`: Channel subscribed and active (`SUBSCRIBED`). Triggers catch-up reconciliation.
- `RECONNECTING`: Network interruption detected or socket timeout (`TIMED_OUT`).
- `DISCONNECTED`: Cleanly unsubscribed upon leaving lobby, removal, room closure, or unmounting.
- `ERROR`: Channel error or authorization rejection.

### Mobile Reconnection & Catch-Up:
1. **Network Interruption (`online` / `offline`):** Automatically switches to `RECONNECTING` and re-subscribes with authoritative catch-up when online (unless removed/closed).
2. **Mobile Screen Sleep / Tab Backgrounding (`visibilitychange`):** Verifies channel health on resume and triggers authoritative state catch-up.
3. **Burst Coalescing (Debouncing):** 150ms debounce coalesces rapid event bursts into a single authoritative fetch.
4. **Manual Fallback:** **"Sync Roster"** button remains available in the Convoy Lobby.

---

## 6. Frontend Module Structure

All Realtime logic is modularized in `src/features/rooms/realtime/`:

- [types.ts](file:///c:/Users/sapta/OneDrive/Desktop/Project/Vayro/src/features/rooms/realtime/types.ts): Strongly typed statuses, event contracts, and interfaces.
- [event-parser.ts](file:///c:/Users/sapta/OneDrive/Desktop/Project/Vayro/src/features/rooms/realtime/event-parser.ts): Strictly validates `rooms` `UPDATE` payloads, cross-room filtering, and `syncVersion`.
- [room-channel-manager.ts](file:///c:/Users/sapta/OneDrive/Desktop/Project/Vayro/src/features/rooms/realtime/room-channel-manager.ts): Singleton channel manager, monotonic `syncVersion` guard, debounce timer, and network listeners.
- [use-room-realtime.ts](file:///c:/Users/sapta/OneDrive/Desktop/Project/Vayro/src/features/rooms/realtime/use-room-realtime.ts): React 19 hook for subscription lifecycle management.
- [components/realtime-status-pill.tsx](file:///c:/Users/sapta/OneDrive/Desktop/Project/Vayro/src/features/rooms/realtime/components/realtime-status-pill.tsx): Compact automotive status indicator badge.

---

## 7. Known Limitations & Future Work

- **Idle Removed Member Detection:** Because RLS immediately revokes event delivery to a removed member at the moment of deletion (preventing data leakage), an idle kicked client sitting untouched discovers their removal on their next action (including a rejected GPS location upload), tab/screen wake, network reconnect, or manual Sync Roster check. When an active member leaves or is removed, remaining members receive the Phase 06.1 `rooms` `UPDATE` (`member_left`), refresh `members`, and immediately reconcile `useConvoyLocation` against `getRoomLocations` without relying on `DELETE` events on `member_locations`.
- **Supabase Realtime Free Tier Limits:** Supabase free tier supports up to 200 concurrent Realtime connections.
- **Offline Mesh Fallback (Future Phase):** Future phases will address cellular dead zones.
