# VAYRO — Crew Radio: LiveKit Push-to-Talk (Phase 08)

> **Product:** VAYRO — MOVE AS ONE.  
> **Phase:** 08 / 08.1 of 12 — Crew Radio (WebRTC Half-Duplex Push-to-Talk & Revocation Hardening)  
> **Stack:** LiveKit (`livekit-client`, `livekit-server-sdk`), Supabase PostgreSQL (`radio_floor_leases`), RLS-Gated Realtime, Next.js Route Handlers

---

## 1. Architecture Overview

Phase 08 delivers live, audio-only convoy walkie-talkie communication on `/room/[code]/map` (floating map bar + inline PTT) and `/room/[code]/radio`, hardened by the Phase 08.1 Security & Lifecycle Audit:

1. **Client (`src/features/communication/`):**
   - `useLivekitRoom`: Manages the LiveKit `Room` connection, audio-only track playback, autoplay unlock (`room.startAudio()`), 5-minute token refresh (without cutting off active speech mid-transmission), server roster reconciliation triggers on member drop/unexpected peer connect, and automatic teardown on disconnect, member removal, room closure, or sign-out.
   - `usePushToTalk`: Coordinates microphone permission consent, authoritative floor acquisition, 15s lease heartbeat renewal, Web Audio chirp feedback, haptic buzz, and safe `keepalive: true` release on `pointerup`, `pointercancel`, `blur`, `pagehide`, `visibilitychange`, and unmount.
   - UI components: `CrewRadio`, `CrewRadioView`, `PushToTalkButton`, `RadioStatus`, `ActiveSpeaker`, `RadioParticipantList`.
2. **Trusted Next.js Backend (`src/app/api/radio/` & `src/lib/livekit/server.ts`):**
   - `POST /api/radio/token`: Authenticates the Supabase user (Bearer JWT or SSR cookies using the anon key—never bypassing RLS), verifies active room membership via `verify_convoy_radio_access`, and mints a short-lived 5-minute (`300s`) LiveKit JWT with `canPublish: false`.
   - `POST /api/radio/floor`: Executes atomic floor acquisition/renewal/release (`acquire_radio_floor_atomic`, `renew_radio_floor_atomic`, `release_radio_floor_atomic`), revokes or forcibly disconnects evicted/expired speakers (`revokeOrDisconnectLiveKitSpeaker`), enforces disconnect/close on failed renewal auth checks, and dynamically toggles `TrackSource.MICROPHONE` publishing permission on LiveKit.
   - `POST /api/radio/revoke`: PostgreSQL-verified revocation & drift reconciliation supporting `kick_member` (with `revokeTokenTs`), `close_room`, `leave_self` (including last-member room closure), and `reconcile_room` (`listParticipants` diffed against authoritative PostgreSQL `room_members`).
3. **Database Authoritative Floor (`supabase/migrations/20261129000010_radio_speaking_floor.sql` & `20261129000011_radio_security_audit_fixes.sql`):**
   - `public.radio_floor_leases` stores a single floor row per room (`room_id` primary key) and uses `FOR SHARE` on `public.rooms` + `FOR UPDATE` on `radio_floor_leases` so concurrent requests cannot yield two simultaneous owners.
   - Migration 11 adds `verify_radio_host_revoke`, `verify_radio_self_leave_revocation`, `get_active_radio_roster`, and kicked-user checks in `renew_radio_floor_atomic`.

---

## 2. LiveKit Account & Environment Setup

### Environment Variables (`.env.local`)
```env
LIVEKIT_URL=wss://your-project.livekit.cloud
LIVEKIT_API_KEY=your-livekit-api-key
LIVEKIT_API_SECRET=your-livekit-api-secret
```
*(Optionally `NEXT_PUBLIC_LIVEKIT_URL` may also be set; when only `LIVEKIT_URL` is set, `/api/radio/token` supplies the WebSocket URL only to authenticated active room members. `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET` remain strictly server-side.)*

### Setup Steps (LiveKit Cloud or Self-Hosted LiveKit Server)
1. Create a free LiveKit Cloud project at [https://livekit.io](https://livekit.io) (or deploy an open-source LiveKit server).
2. Generate an API Key and API Secret in your project settings.
3. Paste `LIVEKIT_URL`, `LIVEKIT_API_KEY`, and `LIVEKIT_API_SECRET` into `.env.local` and restart Next.js.
4. Apply Migrations 10 & 11 (`20261129000010_radio_speaking_floor.sql`, `20261129000011_radio_security_audit_fixes.sql`) in Supabase SQL Editor.

> [!NOTE]
> **Service Limits & Cost:** VAYRO sends audio only (zero video, zero egress/recording), keeping bandwidth low. Check your LiveKit provider's current free-tier participant-minute and concurrent-connection quotas before running large convoys. When credentials are missing, VAYRO displays an explicit configuration-required card without crashing or simulating audio.

---

## 3. Token & Speaking-Floor Security Model

### Short-Lived Read-Only Tokens (`/api/radio/token`)
- Client-supplied `userId`, `identity`, or LiveKit `room` names are ignored.
- Server verifies the caller via Supabase `auth.getUser()` and `verify_convoy_radio_access` (rejecting unauthenticated callers, non-members, `room_kicked_users`, and `closed` rooms).
- LiveKit room name is strictly `vayro-convoy-<room_uuid>`; participant identity is `<room_uuid>:<auth_uid>`.
- Initial token grants: `roomJoin: true`, `canSubscribe: true`, `canPublish: false`, `canPublishSources: []`, `canPublishData: false`, `canUpdateOwnMetadata: false`.

### Single-Speaker Floor Arbitration (`/api/radio/floor`)
1. Caller presses and holds **PTT**.
2. `acquire_radio_floor_atomic` acquires `FOR SHARE` on `public.rooms` and `FOR UPDATE` on `public.radio_floor_leases`.
3. If another active speaker holds an unexpired lease (`expires_at > now()`), PostgreSQL returns `channel_busy` (`409 Conflict`).
4. If an expired prior speaker's lease is preempted, the backend calls `RoomServiceClient.updateParticipant` (`canPublish: false`) and mutes any active microphone track on that old participant **before** granting `canPublish: true` (`TrackSource.MICROPHONE`) to the new speaker.
5. If LiveKit fails to apply the speaker permission, the route handler immediately calls `release_radio_floor_atomic` to roll back the database lease cleanly.
6. Releasing PTT (or browser `blur`, `pointercancel`, `visibilitychange`, unmount) stops and unpublishes local microphone tracks immediately, calls `release_radio_floor_atomic` (owner-only via `auth.uid()` + `lease_id` fencing), and revokes `canPublish: false` on LiveKit.

---

## 4. Microphone Permissions & Browser Limitations

- **Explicit Consent Before `getUserMedia`:** VAYRO never opens the microphone on page mount. On first PTT press when permission is ungranted (`PROMPT_REQUIRED` / `UNKNOWN`), a disclosure modal explains live half-duplex transmission and confirms no audio recording before requesting browser microphone access.
- **Autoplay Restrictions (iOS Safari / Mobile Chrome):** If the browser blocks incoming WebRTC audio playback before a user gesture, `RadioStatus` surfaces a high-contrast **"Tap to Enable Audio"** button (`room.startAudio()`).
- **Hardware & OS Interruptions:** Browser tab backgrounding (`visibilitychange -> hidden`), window focus loss (`blur`), phone calls, or pointer cancellation automatically stop transmission and release the floor lease. Background browser/PWA voice transmission while the screen is locked is restricted by mobile OS power/audio policies.

---

## 5. Manual Two-Device Voice Verification Checklist

> [!IMPORTANT]
> Requires Migrations `000001`–`000010` applied in Supabase **and** valid `LIVEKIT_URL`, `LIVEKIT_API_KEY`, and `LIVEKIT_API_SECRET` configured in `.env.local`.

1. **Auto-Tuned Group Channel (Two Devices):**
   - Device A creates a convoy room and opens **Walkie-Talkie** (`/room/[code]/radio`) or **Live Convoy Map** (`/room/[code]/map`).
   - Device B joins with the code and opens **Walkie-Talkie** or **Live Convoy Map**.
   - Confirm both automatically tune in (`CH 01 LIVE` / `RADIO LIVE`) with zero manual connect step.
2. **Transmit & Hear Audio:**
   - Device A presses and holds **HOLD PTT / HOLD TO TALK**, grants microphone permission on the consent modal, then holds **PTT** again until `TRANSMITTING` (`LIVE TX` / `TALKING`).
   - Speak cleanly; verify Device B hears live audio, sees Device A in `ActiveSpeaker` (or the map's speaker badge), and sees **CHANNEL BUSY** on its PTT button.
   - Verify Device B cannot acquire the floor while Device A is holding PTT.
3. **Release & Turn-Taking:**
   - Device A releases PTT -> status returns to `IDLE` (`CHANNEL CLEAR`), microphone LED turns off.
   - Device B immediately holds PTT and speaks -> Device A hears Device B cleanly.
4. **Member Removal & Room Closure:**
   - Host removes Device B or closes the convoy -> Device B's LiveKit room disconnects with `revokeTokenTs`, floor clears immediately, and Device B cannot request new radio tokens or floor leases.

---

## 6. Hardening & Lifecycle Revocation Notes (Phase 08.1)

- Removed or departing members are disconnected from LiveKit with `revokeTokenTs` via `POST /api/radio/revoke` (`kick_member`, `leave_self`, `close_room`), awaited with `keepalive: true` in `SupabaseRoomRepository` before page navigation.
- Direct database RPC removals that bypass the frontend repository are reconciled automatically by remaining active peers invoking `POST /api/radio/revoke` (`action: "reconcile_room"`), which diffs `RoomServiceClient.listParticipants` against PostgreSQL `room_members`.
- Remaining architectural limitation: PostgreSQL triggers cannot make outbound authenticated HTTP calls to LiveKit directly without external webhook/Edge Function credentials; if all members vanish or a room closes via a raw out-of-band SQL call when no peer tab is open, cached LiveKit JWTs expire naturally within `300s` (5 minutes).
