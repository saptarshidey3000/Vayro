# VAYRO — Supabase Integration & Setup Guide

> **Product:** VAYRO — MOVE AS ONE.  
> **Phase:** 05 — Supabase Integration & Shared Room Backend  
> **Architecture:** Supabase PostgreSQL, Anonymous Authentication, Row Level Security (RLS) & Atomic RPCs

---

## 1. Overview

Phase 05 connects VAYRO to Supabase PostgreSQL, enabling different drivers and passengers on different devices (smartphones, tablets, desktops) to share the same convoy room in real time.

When Supabase credentials are configured in `.env.local`, VAYRO automatically switches from local in-browser mode to the persistent cloud backend.

---

## 2. Setting Up Your Supabase Project (Step-by-Step)

### Step 1: Create a Free Supabase Project
1. Go to [https://supabase.com](https://supabase.com) and sign in or create a free account.
2. Click **"New Project"**.
3. Set a Project Name (e.g. `vayro-production` or `vayro-dev`).
4. Set a strong Database Password (store this securely).
5. Choose a region closest to your target driving groups.
6. Click **"Create new project"** (takes ~1-2 minutes to provision).

---

### Step 2: Retrieve API Credentials
1. In your Supabase Project Dashboard, navigate to **Project Settings** (gear icon at bottom left).
2. Click on **"API"** under Configuration.
3. Locate:
   - **Project URL:** `https://your-project-id.supabase.co`
   - **Project API Keys -> `anon` / `public`:** `eyJh...`
4. Open [.env.local](file:///c:/Users/sapta/OneDrive/Desktop/Project/Vayro/.env.local) in your VAYRO repository and paste them:

```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project-id.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJh...your-anon-key...
```

---

### Step 3: Enable Anonymous Authentication
VAYRO offers frictionless, zero-registration guest access for drivers:
1. In your Supabase Dashboard, click on **Authentication** in the sidebar.
2. Under Configuration, click **Providers**.
3. Locate **"Anonymous"** in the list of providers.
4. Toggle **"Enable Anonymous Sign-ins"** to **ON**.
5. Click **Save**.

> [!IMPORTANT]
> If Anonymous Sign-in is not enabled in your Supabase project, room creation and joining will throw an explicit configuration error directing you to enable this toggle.

---

### Step 4: Execute Database Migrations
1. In the Supabase Dashboard, click on **SQL Editor** in the left sidebar.
2. Click **"New query"**.
3. **Run Migration 1 (Initial Schema):**
   - Copy contents of [supabase/migrations/20261129000001_create_rooms_and_members.sql](file:///c:/Users/sapta/OneDrive/Desktop/Project/Vayro/supabase/migrations/20261129000001_create_rooms_and_members.sql).
   - Paste into SQL Editor and click **"Run"**.
4. **Run Migration 2 (RLS Recursion Fix):**
   - Click **"New query"**.
   - Copy contents of [supabase/migrations/20261129000002_rls_security_hardening.sql](file:///c:/Users/sapta/OneDrive/Desktop/Project/Vayro/supabase/migrations/20261129000002_rls_security_hardening.sql).
   - Paste into SQL Editor and click **"Run"**.
5. **Run Migration 3 (Trigger Repair & Defense-in-Depth):**
   - Click **"New query"**.
   - Copy contents of [supabase/migrations/20261129000003_repair_security_triggers.sql](file:///c:/Users/sapta/OneDrive/Desktop/Project/Vayro/supabase/migrations/20261129000003_repair_security_triggers.sql).
   - Paste into SQL Editor and click **"Run"**.
6. **Run Migration 4 (Security Boundary Hardening):**
   - Click **"New query"**.
   - Copy contents of [supabase/migrations/20261129000004_security_boundary_hardening.sql](file:///c:/Users/sapta/OneDrive/Desktop/Project/Vayro/supabase/migrations/20261129000004_security_boundary_hardening.sql).
   - Paste into SQL Editor and click **"Run"**.
7. **Run Migration 5 (Realtime Publication):**
   - Click **"New query"**.
   - Copy contents of [supabase/migrations/20261129000005_realtime_publication.sql](file:///c:/Users/sapta/OneDrive/Desktop/Project/Vayro/supabase/migrations/20261129000005_realtime_publication.sql).
   - Paste into SQL Editor and click **"Run"**.
8. **Run Migration 6 (Realtime Security & DELETE-Event Hardening):**
   - Click **"New query"**.
   - Copy contents of [supabase/migrations/20261129000006_realtime_security_hardening.sql](file:///c:/Users/sapta/OneDrive/Desktop/Project/Vayro/supabase/migrations/20261129000006_realtime_security_hardening.sql).
   - Paste into SQL Editor and click **"Run"**.
9. **Run Migration 7 (Live Location Tracking & Convoy Maps):**
   - Click **"New query"**.
   - Copy contents of [supabase/migrations/20261129000007_member_locations.sql](file:///c:/Users/sapta/OneDrive/Desktop/Project/Vayro/supabase/migrations/20261129000007_member_locations.sql).
   - Paste into SQL Editor and click **"Run"**.
10. **Run Migration 8 (Phase 07.1 Location Security & Cleanup Audit Fixes):**
   - Click **"New query"**.
   - Copy contents of [supabase/migrations/20261129000008_location_security_audit_fixes.sql](file:///c:/Users/sapta/OneDrive/Desktop/Project/Vayro/supabase/migrations/20261129000008_location_security_audit_fixes.sql).
   - Paste into SQL Editor and click **"Run"**.
11. **Run Migration 9 (Phase 07.1.1 Room Lock Concurrency Fix — `FOR SHARE`):**
   - Click **"New query"**.
   - Copy contents of [supabase/migrations/20261129000009_fix_location_room_share_lock.sql](file:///c:/Users/sapta/OneDrive/Desktop/Project/Vayro/supabase/migrations/20261129000009_fix_location_room_share_lock.sql).
   - Paste into SQL Editor and click **"Run"**.
12. **Run Migration 10 (Phase 08 Crew Radio Speaking Floor):**
   - Click **"New query"**.
   - Copy contents of [supabase/migrations/20261129000010_radio_speaking_floor.sql](file:///c:/Users/sapta/OneDrive/Desktop/Project/Vayro/supabase/migrations/20261129000010_radio_speaking_floor.sql).
   - Paste into SQL Editor and click **"Run"**.
13. **Run Migration 11 (Phase 08.1 Crew Radio Security & Revocation Audit Fixes):**
   - Click **"New query"**.
   - Copy contents of [supabase/migrations/20261129000011_radio_security_audit_fixes.sql](file:///c:/Users/sapta/OneDrive/Desktop/Project/Vayro/supabase/migrations/20261129000011_radio_security_audit_fixes.sql).
   - Paste into SQL Editor and click **"Run"**.
14. Verify output confirms:
   - `rooms` and `room_members` tables created with indexes and constraints.
   - Non-recursive helper function `get_auth_user_room_ids()` applied to RLS policies.
   - Guard trigger `trg_guard_member_role_changes` declared as `SECURITY INVOKER` with dual verification (`current_user` check + transaction-scoped `vayro.trusted_context`).
   - Direct table-level write operations (`INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER`) fully revoked from `authenticated`, `anon`, and `PUBLIC`.
   - Obsolete client mutation RLS policies removed (`Host can update their room`, `Users can update their own member record`, `Users can delete own record or host can remove members`).
   - Tables strictly read-only (`SELECT` only) for clients via RLS; all mutations strictly routed through atomic `SECURITY DEFINER` procedures.
   - `public.room_members` removed from `supabase_realtime` publication and `REPLICA IDENTITY DEFAULT` restored on both tables; `public.rooms` publishes strictly RLS-gated `UPDATE` sync signals (`sync_version`, `last_event_type`) driven by atomic database triggers.
   - `public.member_locations` table created with `ON DELETE CASCADE` composite FK to `room_members`, active-room member-only `SELECT` RLS, closure purge trigger, and `upsert_member_location_atomic` / `clear_member_location_atomic` RPCs.

---

## 3. Database Schema Reference

### `rooms` Table

| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | UUID | PRIMARY KEY, DEFAULT gen_random_uuid() | Unique room identifier |
| `code` | TEXT | NOT NULL, UNIQUE | 6-character room code (`VY-XXXXXX`) |
| `name` | TEXT | NOT NULL (3–40 chars) | Convoy title / callout |
| `description` | TEXT | NULLABLE (max 120 chars) | Route notes / radio channel |
| `convoy_type` | TEXT | CHECK in ('car', 'motorcycle', 'mixed', 'roadtrip') | Formation category |
| `max_members` | INTEGER | CHECK (>= 2 AND <= 20) | Maximum vehicle capacity |
| `status` | TEXT | CHECK in ('active', 'closed') | Room operational state |
| `host_user_id` | UUID | NOT NULL | Authenticated Supabase user ID of current host |
| `sync_version` | BIGINT | NOT NULL, DEFAULT 1 | Monotonic revision counter incremented atomically on updates |
| `last_event_type` | TEXT | NOT NULL, DEFAULT 'room_created' | Classification of last committed room or membership event |
| `created_at` | TIMESTAMPTZ | NOT NULL, DEFAULT now() | Room creation timestamp |
| `updated_at` | TIMESTAMPTZ | NOT NULL, DEFAULT now() | Last update timestamp |

### `room_members` Table

| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | UUID | PRIMARY KEY, DEFAULT gen_random_uuid() | Unique membership record |
| `room_id` | UUID | FK -> rooms(id) ON DELETE CASCADE | Target convoy room |
| `user_id` | UUID | NOT NULL | Authenticated Supabase user ID |
| `guest_id` | TEXT | NOT NULL | Driver display name / callsign |
| `display_name` | TEXT | NOT NULL | Driver name |
| `callsign` | TEXT | NOT NULL | Convoy radio callsign |
| `vehicle_type` | TEXT | CHECK in ('car', 'motorcycle', 'other', 'suv', 'truck', 'lead') | Vehicle classification |
| `vehicle_label` | TEXT | NULLABLE | Specific vehicle model (e.g. BMW M3) |
| `avatar_color` | TEXT | NULLABLE | Hex color code |
| `role` | TEXT | CHECK in ('host', 'lead', 'tail', 'member') | Tactical convoy role |
| `is_host` | BOOLEAN | NOT NULL, DEFAULT false | Convoy host flag |
| `readiness` | TEXT | CHECK in ('ready', 'not_ready') | Departure preparation state |
| `joined_at` | TIMESTAMPTZ | NOT NULL, DEFAULT now() | Enrollment timestamp |

### `member_locations` Table (Phase 07 — Latest Position Only)

| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | UUID | PRIMARY KEY, DEFAULT gen_random_uuid() | Unique latest location record |
| `room_id` | UUID | FK -> rooms(id) ON DELETE CASCADE | Active convoy room |
| `member_id` | UUID | NOT NULL | Member record UUID |
| `user_id` | UUID | UNIQUE(room_id, user_id), Composite FK -> room_members(room_id, user_id) ON DELETE CASCADE | Authenticated user identity |
| `guest_id` | TEXT | NOT NULL | Driver callsign snapshot |
| `latitude` | DOUBLE PRECISION | NULLABLE (-90..90 when sharing) | WGS84 latitude |
| `longitude` | DOUBLE PRECISION | NULLABLE (-180..180 when sharing) | WGS84 longitude |
| `accuracy` | DOUBLE PRECISION | CHECK (0..5000) | Horizontal accuracy in metres |
| `heading` | DOUBLE PRECISION | CHECK (0..360) | Course over ground in degrees |
| `speed` | DOUBLE PRECISION | CHECK (0..150) | Speed in m/s |
| `is_sharing` | BOOLEAN | NOT NULL, DEFAULT true | Active sharing state |
| `recorded_at` | TIMESTAMPTZ | NOT NULL, DEFAULT now() | Sensor fix timestamp |
| `updated_at` | TIMESTAMPTZ | NOT NULL, DEFAULT now() | Server write timestamp |

---

## 4. Row Level Security (RLS) Architecture

To prevent recursive policy loops in PostgreSQL while strictly protecting driver privacy:

1. **No Public Enumeration:** Unauthenticated visitors cannot browse private room records or member rosters.
2. **Non-recursive Member Query:** `rooms` policies check membership against `room_members` directly using `auth.uid()`, with zero cyclical dependencies.
3. **Safe Pre-join Lookup:** The `get_room_by_code_public(p_code)` stored procedure returns only safe, sanitized metadata (room title, convoy type, current member count, max capacity) so drivers can inspect a convoy before joining without exposing member details to non-members.
4. **Host Authorization:** Sensitive operations (updating convoy name, closing convoy, assigning roles, kicking members) enforce `auth.uid() = host_user_id` directly in database triggers and atomic functions.

---

## 5. Testing Cross-Device Shared Rooms

Once your Supabase project is configured:

1. **Host (Device A):**
   - Open VAYRO (`http://localhost:3000` or deployed URL).
   - Click **Create a Room** (enter callsign e.g. "ApexOne", Car Convoy).
   - Create room "Sunday Alpine Run".
   - You will see the lobby with code (e.g. `VY-7K4P9Q`) and badge **"SUPABASE CLOUD"**.
2. **Passenger / Follower (Device B or Private Browser Window):**
   - Open VAYRO on your phone or in an incognito window.
   - Click **Join a Room** (enter callsign e.g. "ShadowTwo").
   - Enter code `VY-7K4P9Q`.
   - Click **Join Convoy**.
3. **Verification:**
   - Both devices now show both members in the Formation Roster in the database.
   - On Device A or B, tap **"MARK AS READY"** / **"READY FOR DEPARTURE"**.
   - Tap **"Sync Roster"** on the other device: readiness ratio updates to `2 / 2 DRIVERS READY` directly from Supabase!

---

## 6. Common Issues & Troubleshooting

| Error | Root Cause | Solution |
| :--- | :--- | :--- |
| `Anonymous sign-in is disabled in your Supabase project` | Supabase Anonymous Provider is toggled off | Go to Supabase Studio -> Authentication -> Providers -> Anonymous, toggle ON and Save. |
| `Supabase environment variables ... are missing` | Missing credentials in `.env.local` | Ensure `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` are populated in `.env.local` and restart the dev server. |
| `Convoy room with code ... could not be found` | Code typed incorrectly or room closed | Verify the 6-character code matches `VY-XXXXXX`. Check if room was closed by the host. |
| `This convoy has reached its maximum capacity` | Room reached `max_members` | Host can increase capacity in Convoy Settings. |
