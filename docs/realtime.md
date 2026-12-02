# VAYRO — Realtime Room Synchronization (Phase 06)

> **Product:** VAYRO — MOVE AS ONE.  
> **Phase:** 06 of 12 — Realtime Room Synchronization  
> **Architecture:** Supabase Realtime (`postgres_changes`), Non-recursive RLS Filtering, `REPLICA IDENTITY FULL`, Authoritative State Reconciliation

---

## 1. Overview

Phase 06 establishes real-time synchronization across devices in VAYRO. When any convoy event occurs—a member joins, leaves, is removed by the host, toggles readiness, has their formation role changed, or when the host closes the convoy—all connected mobile devices and clients in the convoy receive instant live updates without requiring manual page refreshes.

---

## 2. Chosen Realtime Architecture & Security Decision

### Why `postgres_changes` + Authoritative State Reconciliation?

We investigated two architectural patterns:
1. **Client-Broadcast Channels:** Untrusted clients emit broadcast events directly via WebSockets.
2. **Database Replication (`postgres_changes`) + Authoritative Reconciliation:** The PostgreSQL database engine emits WAL records upon transaction commit. Authenticated clients subscribe with row-level RLS filters and reconcile state authoritatively.

### Security Comparison:

| Criterion | Client-Broadcast Channels | Database Replication (`postgres_changes`) |
| :--- | :--- | :--- |
| **Tamper Resistance** | Vulnerable: clients could forge fake role/host events. | **Unbreachable:** Events originate strictly from PostgreSQL WAL commits. |
| **RLS Integrity** | Requires additional messaging security layer. | **Native:** Supabase Realtime checks table `SELECT` RLS policy for the subscriber's JWT. |
| **Privilege Model** | Independent of table privileges. | **Zero Weakening:** Direct `INSERT`, `UPDATE`, `DELETE` remain 100% revoked. |
| **State Consistency** | Payloads might drift from database truth. | **Guaranteed:** Reconciled directly against authoritative Supabase RPCs/tables. |

**Selected Decision:** We chose **Supabase Postgres Changes with Authoritative State Reconciliation**.
- Realtime events are treated as **untrusted signaling triggers**.
- Upon receiving a validated event for the subscribed room, the client executes a debounced (150ms) authoritative state refresh using `roomService.getRoomById()` and `roomService.getRoomMembers()`.
- Even if an attacker were to inject an invalid event payload into their local browser socket, the client reconciles against PostgreSQL, ensuring client state can never drift or be forged.

---

## 3. Database Replication & Migration 5

For Supabase Realtime to stream row-level changes, two database configurations are applied in [supabase/migrations/20261129000005_realtime_publication.sql](file:///c:/Users/sapta/OneDrive/Desktop/Project/Vayro/supabase/migrations/20261129000005_realtime_publication.sql):

1. **`REPLICA IDENTITY FULL`**:
   ```sql
   ALTER TABLE public.rooms REPLICA IDENTITY FULL;
   ALTER TABLE public.room_members REPLICA IDENTITY FULL;
   ```
   *Rationale:* By default, PostgreSQL logical replication includes only the primary key on `UPDATE` and `DELETE`. `REPLICA IDENTITY FULL` ensures the complete `OLD` row (including `room_id`, `guest_id`, `role`, and `is_host`) is broadcast, allowing client-side filters (`room_id=eq.${roomId}`) and event parsers to identify departed members and room IDs.

2. **`supabase_realtime` Publication**:
   ```sql
   ALTER PUBLICATION supabase_realtime ADD TABLE public.rooms;
   ALTER PUBLICATION supabase_realtime ADD TABLE public.room_members;
   ```
   *Rationale:* Registers the tables with Supabase's CDC (Change Data Capture) replication stream.

---

## 4. Realtime Event Contracts

Incoming PostgreSQL change payloads are parsed and normalized by `src/features/rooms/realtime/event-parser.ts`:

| Event Type | Trigger Table | Operation | Trigger Condition |
| :--- | :--- | :--- | :--- |
| `room_created` | `rooms` | `INSERT` | New convoy room record created |
| `room_updated` | `rooms` | `UPDATE` | Room name, description, or capacity modified |
| `room_closed` | `rooms` | `UPDATE` / `DELETE` | `NEW.status = 'closed'` or room record deleted |
| `member_joined` | `room_members` | `INSERT` | New driver/vehicle joined convoy roster |
| `member_left` | `room_members` | `DELETE` | Member left or was dismissed by host |
| `member_readiness_changed` | `room_members` | `UPDATE` | `NEW.readiness <> OLD.readiness` |
| `member_role_changed` | `room_members` | `UPDATE` | `NEW.role <> OLD.role` (`lead`, `tail`, `member`) |
| `host_changed` | `room_members` / `rooms` | `UPDATE` | `NEW.is_host <> OLD.is_host` or `host_user_id` updated |

### Cross-Room Isolation:
The parser strictly discards any event where `payload.roomId !== currentSubscribedRoomId`. Subscriptions are filtered server-side (`id=eq.${roomId}` and `room_id=eq.${roomId}`) and validated client-side.

---

## 5. Connection Lifecycle & Resilience

### Status State Machine:
- `CONNECTING`: Establishing WebSocket connection to Supabase Realtime.
- `CONNECTED`: Channel subscribed and active (`SUBSCRIBED`). Live indicator displays green pulsing glow.
- `RECONNECTING`: Network interruption detected or socket timeout (`TIMED_OUT`).
- `DISCONNECTED`: Cleanly unsubscribed upon leaving lobby or unmounting.
- `ERROR`: Channel error or authorization rejection.

### Mobile Reconnection & Catch-Up:
1. **Network Interruption (`online` / `offline`):**
   - When connection drops, status switches to `RECONNECTING`.
   - When device comes back online, `RoomChannelManager` automatically reconnects and triggers an authoritative state reconciliation.
2. **Mobile Screen Sleep / Tab Backgrounding (`visibilitychange`):**
   - Smartphones running mobile browsers often suspend WebSockets when the screen turns off.
   - When the driver reopens their phone (`document.visibilityState === 'visible'`), the manager verifies channel health, reconnects if needed, and triggers a state refresh to recover any events missed while sleeping.
3. **Burst Coalescing (Debouncing):**
   - When multiple members join or toggle readiness simultaneously, events are coalesced within a 150ms window into a single database refresh, preventing query spam.
4. **Manual Fallback:**
   - The manual **"Sync Roster"** button remains present in the room lobby as an explicit user-driven escape hatch.

---

## 6. Frontend Module Structure

All Realtime logic is modularized in `src/features/rooms/realtime/`:

- [types.ts](file:///c:/Users/sapta/OneDrive/Desktop/Project/Vayro/src/features/rooms/realtime/types.ts): Strongly typed statuses, event contracts, and interfaces.
- [event-parser.ts](file:///c:/Users/sapta/OneDrive/Desktop/Project/Vayro/src/features/rooms/realtime/event-parser.ts): Payload sanitization, event classification, and cross-room filtering.
- [room-channel-manager.ts](file:///c:/Users/sapta/OneDrive/Desktop/Project/Vayro/src/features/rooms/realtime/room-channel-manager.ts): Channel lifecycle, deduplication, debounce timer, and network event listeners.
- [use-room-realtime.ts](file:///c:/Users/sapta/OneDrive/Desktop/Project/Vayro/src/features/rooms/realtime/use-room-realtime.ts): React 19 hook providing reactive status and event handlers.
- [components/realtime-status-pill.tsx](file:///c:/Users/sapta/OneDrive/Desktop/Project/Vayro/src/features/rooms/realtime/components/realtime-status-pill.tsx): Compact automotive status indicator badge.

---

## 7. Known Limitations & Future Work

- **Supabase Realtime Free Tier Limits:** Supabase free tier supports up to 200 concurrent Realtime connections, which comfortably supports ~20 concurrent 10-vehicle convoys.
- **Offline Mesh Fallback (Future Phase):** When driving outside cellular coverage, WebSockets pause. Future phases will introduce WebRTC P2P mesh and offline local radio sync.
