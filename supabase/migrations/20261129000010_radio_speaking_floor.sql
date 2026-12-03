-- ==============================================================================
-- VAYRO Migration: Phase 08 — Crew Radio Speaking Floor & Authorization
-- ==============================================================================
--
-- Security & Concurrency Architecture:
-- 1. Single active speaker per room enforced atomically in PostgreSQL via
--    `public.radio_floor_leases` (`room_id` PRIMARY KEY) + `FOR UPDATE` row lock.
-- 2. Direct client INSERT/UPDATE/DELETE privileges are completely revoked;
--    only active room members in active rooms may SELECT via RLS.
-- 3. All floor acquisitions, renewals, and releases derive caller identity
--    strictly from `auth.uid()` inside SECURITY DEFINER RPCs.
-- 4. Room-row lock hierarchy (`public.rooms FOR SHARE` -> `radio_floor_leases
--    FOR UPDATE`) matches Migration 9 (`000009`) to prevent deadlocks and race
--    conditions during concurrent room closure.
-- 5. Member departure/kick clears an active speaker's floor cleanly via
--    UPDATE (`is_transmitting = false`) so Realtime propagates without DELETE
--    event reliance. Room closure purges the floor row completely.
-- ==============================================================================

-- 1. Create Speaking Floor Table (one authoritative floor state row per room)
CREATE TABLE IF NOT EXISTS public.radio_floor_leases (
  room_id UUID PRIMARY KEY REFERENCES public.rooms(id) ON DELETE CASCADE,
  speaker_user_id UUID,
  speaker_member_id UUID,
  participant_identity TEXT,
  speaker_callsign TEXT,
  lease_id UUID,
  is_transmitting BOOLEAN NOT NULL DEFAULT false,
  acquired_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT valid_radio_floor_state CHECK (
    (
      is_transmitting = false
      AND speaker_user_id IS NULL
      AND speaker_member_id IS NULL
      AND participant_identity IS NULL
      AND speaker_callsign IS NULL
      AND lease_id IS NULL
      AND acquired_at IS NULL
      AND expires_at IS NULL
    )
    OR (
      is_transmitting = true
      AND speaker_user_id IS NOT NULL
      AND speaker_member_id IS NOT NULL
      AND participant_identity IS NOT NULL
      AND speaker_callsign IS NOT NULL
      AND lease_id IS NOT NULL
      AND acquired_at IS NOT NULL
      AND expires_at IS NOT NULL
    )
  )
);

-- 2. Enable RLS & Revoke Direct Client Writes
ALTER TABLE public.radio_floor_leases ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.radio_floor_leases FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.radio_floor_leases FROM authenticated, anon, PUBLIC;
GRANT SELECT ON public.radio_floor_leases TO authenticated;

DROP POLICY IF EXISTS "Members can view active convoy radio floor" ON public.radio_floor_leases;
CREATE POLICY "Members can view active convoy radio floor"
  ON public.radio_floor_leases
  FOR SELECT
  TO authenticated
  USING (
    room_id IN (SELECT public.get_auth_user_room_ids())
    AND EXISTS (
      SELECT 1 FROM public.rooms r
      WHERE r.id = room_id AND r.status = 'active'
    )
  );

-- 3. Automatic Cleanup Triggers (Member Removal/Departure & Room Closure)
CREATE OR REPLACE FUNCTION public.release_radio_floor_on_member_delete()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  UPDATE public.radio_floor_leases
  SET
    speaker_user_id = NULL,
    speaker_member_id = NULL,
    participant_identity = NULL,
    speaker_callsign = NULL,
    lease_id = NULL,
    is_transmitting = false,
    acquired_at = NULL,
    expires_at = NULL,
    updated_at = now()
  WHERE room_id = OLD.room_id
    AND speaker_user_id = OLD.user_id
    AND is_transmitting = true;

  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_release_radio_floor_on_member_delete ON public.room_members;
CREATE TRIGGER trg_release_radio_floor_on_member_delete
  AFTER DELETE ON public.room_members
  FOR EACH ROW
  EXECUTE FUNCTION public.release_radio_floor_on_member_delete();

REVOKE ALL ON FUNCTION public.release_radio_floor_on_member_delete FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.purge_radio_floor_on_room_close()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF (NEW.status = 'closed' AND OLD.status IS DISTINCT FROM 'closed')
     OR (OLD.status = 'closed' AND NEW.status IS DISTINCT FROM 'closed') THEN
    DELETE FROM public.radio_floor_leases WHERE room_id = NEW.id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_purge_radio_floor_on_room_close ON public.rooms;
CREATE TRIGGER trg_purge_radio_floor_on_room_close
  AFTER UPDATE ON public.rooms
  FOR EACH ROW
  EXECUTE FUNCTION public.purge_radio_floor_on_room_close();

REVOKE ALL ON FUNCTION public.purge_radio_floor_on_room_close FROM PUBLIC, anon, authenticated;

-- 4. Verify Active Convoy Radio Membership (Used by Token Issuance)
CREATE OR REPLACE FUNCTION public.verify_convoy_radio_access(
  p_room_id UUID DEFAULT NULL,
  p_room_code TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_user_id UUID;
  v_room RECORD;
  v_member RECORD;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF p_room_id IS NOT NULL THEN
    SELECT * INTO v_room FROM public.rooms WHERE id = p_room_id;
  ELSIF p_room_code IS NOT NULL AND length(trim(p_room_code)) > 0 THEN
    SELECT * INTO v_room FROM public.rooms WHERE code = upper(trim(p_room_code));
  ELSE
    RAISE EXCEPTION 'RoomNotFoundError: Room identifier is required.';
  END IF;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'RoomNotFoundError: Convoy room not found.';
  END IF;

  IF v_room.status = 'closed' THEN
    RAISE EXCEPTION 'RoomClosedError: This convoy room has concluded or been closed.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.room_kicked_users
    WHERE room_id = v_room.id AND user_id = v_user_id
  ) THEN
    RAISE EXCEPTION 'MemberRemovedError: You were removed from this convoy by the host.';
  END IF;

  SELECT * INTO v_member
  FROM public.room_members
  WHERE room_id = v_room.id AND user_id = v_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'UnauthorizedRadioActionError: Active membership in this convoy is required for Crew Radio.';
  END IF;

  RETURN jsonb_build_object(
    'room_id', v_room.id,
    'room_code', v_room.code,
    'room_name', v_room.name,
    'room_status', v_room.status,
    'member_id', v_member.id,
    'user_id', v_user_id,
    'guest_id', v_member.guest_id,
    'display_name', v_member.display_name,
    'callsign', v_member.callsign,
    'role', v_member.role,
    'vehicle_type', v_member.vehicle_type,
    'participant_identity', v_room.id::text || ':' || v_user_id::text
  );
END;
$$;

-- 5. Atomic Speaking Floor Acquisition (Single Active Speaker Mutex)
CREATE OR REPLACE FUNCTION public.acquire_radio_floor_atomic(
  p_room_id UUID,
  p_ttl_seconds INTEGER DEFAULT 30
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_user_id UUID;
  v_room RECORD;
  v_member RECORD;
  v_lease RECORD;
  v_safe_ttl INTEGER;
  v_new_lease_id UUID;
  v_participant_identity TEXT;
  v_evicted_identity TEXT := NULL;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  v_safe_ttl := LEAST(GREATEST(COALESCE(p_ttl_seconds, 30), 10), 60);

  -- Lock parent room FOR SHARE (serializes against room closure without blocking peers)
  SELECT * INTO v_room
  FROM public.rooms
  WHERE id = p_room_id
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'RoomNotFoundError: Convoy room not found.';
  END IF;

  IF v_room.status = 'closed' THEN
    RAISE EXCEPTION 'RoomClosedError: This convoy room has concluded or been closed.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.room_kicked_users
    WHERE room_id = p_room_id AND user_id = v_user_id
  ) THEN
    RAISE EXCEPTION 'MemberRemovedError: You were removed from this convoy by the host.';
  END IF;

  SELECT * INTO v_member
  FROM public.room_members
  WHERE room_id = p_room_id AND user_id = v_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'UnauthorizedRadioActionError: Active membership in this convoy is required to transmit.';
  END IF;

  -- Ensure per-room floor row exists and acquire exclusive row lock
  INSERT INTO public.radio_floor_leases (room_id)
  VALUES (p_room_id)
  ON CONFLICT (room_id) DO NOTHING;

  SELECT * INTO v_lease
  FROM public.radio_floor_leases
  WHERE room_id = p_room_id
  FOR UPDATE;

  -- Reject if another active, unexpired speaker owns the channel
  IF v_lease.is_transmitting = true
     AND v_lease.speaker_user_id IS NOT NULL
     AND v_lease.speaker_user_id <> v_user_id
     AND v_lease.expires_at > now() THEN
    RETURN jsonb_build_object(
      'acquired', false,
      'reason', 'channel_busy',
      'lease', row_to_json(v_lease)
    );
  END IF;

  -- Capture expired prior owner identity so server revokes their LiveKit publish grant
  IF v_lease.is_transmitting = true
     AND v_lease.speaker_user_id IS NOT NULL
     AND v_lease.speaker_user_id <> v_user_id THEN
    v_evicted_identity := v_lease.participant_identity;
  END IF;

  v_new_lease_id := gen_random_uuid();
  v_participant_identity := p_room_id::text || ':' || v_user_id::text;

  UPDATE public.radio_floor_leases
  SET
    speaker_user_id = v_user_id,
    speaker_member_id = v_member.id,
    participant_identity = v_participant_identity,
    speaker_callsign = v_member.display_name,
    lease_id = v_new_lease_id,
    is_transmitting = true,
    acquired_at = now(),
    expires_at = now() + make_interval(secs => v_safe_ttl),
    updated_at = now()
  WHERE room_id = p_room_id
  RETURNING * INTO v_lease;

  RETURN jsonb_build_object(
    'acquired', true,
    'lease_id', v_new_lease_id,
    'participant_identity', v_participant_identity,
    'evicted_participant_identity', v_evicted_identity,
    'lease', row_to_json(v_lease)
  );
END;
$$;

-- 6. Atomic Speaking Floor Renewal (Fenced by lease_id & speaker auth.uid())
CREATE OR REPLACE FUNCTION public.renew_radio_floor_atomic(
  p_room_id UUID,
  p_lease_id UUID,
  p_ttl_seconds INTEGER DEFAULT 30
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_user_id UUID;
  v_room RECORD;
  v_lease RECORD;
  v_safe_ttl INTEGER;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  v_safe_ttl := LEAST(GREATEST(COALESCE(p_ttl_seconds, 30), 10), 60);

  SELECT * INTO v_room
  FROM public.rooms
  WHERE id = p_room_id
  FOR SHARE;

  IF NOT FOUND OR v_room.status = 'closed' THEN
    RAISE EXCEPTION 'RoomClosedError: This convoy room has concluded or been closed.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.room_members
    WHERE room_id = p_room_id AND user_id = v_user_id
  ) THEN
    RAISE EXCEPTION 'UnauthorizedRadioActionError: Active membership is required.';
  END IF;

  SELECT * INTO v_lease
  FROM public.radio_floor_leases
  WHERE room_id = p_room_id
  FOR UPDATE;

  IF NOT FOUND
     OR v_lease.is_transmitting = false
     OR v_lease.speaker_user_id IS DISTINCT FROM v_user_id
     OR v_lease.lease_id IS DISTINCT FROM p_lease_id
     OR v_lease.expires_at <= now() THEN
    RETURN jsonb_build_object(
      'renewed', false,
      'reason', 'lease_lost'
    );
  END IF;

  UPDATE public.radio_floor_leases
  SET
    expires_at = now() + make_interval(secs => v_safe_ttl),
    updated_at = now()
  WHERE room_id = p_room_id
  RETURNING * INTO v_lease;

  RETURN jsonb_build_object(
    'renewed', true,
    'lease', row_to_json(v_lease)
  );
END;
$$;

-- 7. Atomic Speaking Floor Release (Strictly Owner-Only)
CREATE OR REPLACE FUNCTION public.release_radio_floor_atomic(
  p_room_id UUID,
  p_lease_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_user_id UUID;
  v_lease RECORD;
  v_old_identity TEXT;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_lease
  FROM public.radio_floor_leases
  WHERE room_id = p_room_id
  FOR UPDATE;

  IF NOT FOUND OR v_lease.is_transmitting = false THEN
    RETURN jsonb_build_object('released', true, 'was_idle', true);
  END IF;

  IF v_lease.speaker_user_id IS DISTINCT FROM v_user_id THEN
    RAISE EXCEPTION 'UnauthorizedRadioActionError: Only the active floor owner can release the speaking channel.';
  END IF;

  IF p_lease_id IS NOT NULL AND v_lease.lease_id IS DISTINCT FROM p_lease_id THEN
    RETURN jsonb_build_object('released', false, 'reason', 'lease_mismatch');
  END IF;

  v_old_identity := v_lease.participant_identity;

  UPDATE public.radio_floor_leases
  SET
    speaker_user_id = NULL,
    speaker_member_id = NULL,
    participant_identity = NULL,
    speaker_callsign = NULL,
    lease_id = NULL,
    is_transmitting = false,
    acquired_at = NULL,
    expires_at = NULL,
    updated_at = now()
  WHERE room_id = p_room_id;

  RETURN jsonb_build_object(
    'released', true,
    'was_idle', false,
    'participant_identity', v_old_identity
  );
END;
$$;

-- 8. Execution Grants & Realtime Publication
REVOKE ALL ON FUNCTION public.verify_convoy_radio_access FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.verify_convoy_radio_access TO authenticated;

REVOKE ALL ON FUNCTION public.acquire_radio_floor_atomic FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.acquire_radio_floor_atomic TO authenticated;

REVOKE ALL ON FUNCTION public.renew_radio_floor_atomic FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.renew_radio_floor_atomic TO authenticated;

REVOKE ALL ON FUNCTION public.release_radio_floor_atomic FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.release_radio_floor_atomic TO authenticated;

ALTER TABLE public.radio_floor_leases REPLICA IDENTITY DEFAULT;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'radio_floor_leases'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.radio_floor_leases;
    END IF;
  END IF;
END $$;
