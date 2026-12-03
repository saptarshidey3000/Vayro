-- ==============================================================================
-- VAYRO Migration 11: Phase 08.1 — Crew Radio Security & Revocation Audit Fixes
-- ==============================================================================
--
-- Hardens server-side Crew Radio authorization & lifecycle reconciliation:
-- 1. `renew_radio_floor_atomic`: explicitly rejects kicked users even before
--    membership propagation settles.
-- 2. `verify_radio_host_revoke`: verifies caller is room host and validates
--    that either target user is no longer in `room_members` (kick) or room is
--    `closed` (close_room), returning canonical LiveKit identifiers for server
--    revocation without weakening RLS.
-- 3. `verify_radio_self_leave_revocation`: verifies caller is no longer in
--    `room_members` for `p_room_id` before allowing self LiveKit disconnect (and
--    LiveKit room deletion only when `rooms.status = 'closed'`).
-- 4. `get_active_radio_roster`: allows an active non-kicked member (or detects
--    closed room) to trigger server-side LiveKit participant reconciliation when
--    direct database RPCs bypass `/api/radio/revoke`.
-- ==============================================================================

-- 1. Harden `renew_radio_floor_atomic` with kicked-user defense-in-depth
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

  IF EXISTS (
    SELECT 1 FROM public.room_kicked_users
    WHERE room_id = p_room_id AND user_id = v_user_id
  ) THEN
    RAISE EXCEPTION 'MemberRemovedError: You were removed from this convoy by the host.';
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

-- 2. Verify Host Revocation (Kick Member / Close Room)
CREATE OR REPLACE FUNCTION public.verify_radio_host_revoke(
  p_room_id UUID,
  p_target_user_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_user_id UUID;
  v_room RECORD;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_room
  FROM public.rooms
  WHERE id = p_room_id
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'RoomNotFoundError: Convoy room not found.';
  END IF;

  IF v_room.host_user_id IS DISTINCT FROM v_user_id THEN
    RAISE EXCEPTION 'UnauthorizedHostActionError: Only the convoy host can revoke radio access.';
  END IF;

  IF p_target_user_id IS NOT NULL THEN
    IF p_target_user_id = v_user_id THEN
      RAISE EXCEPTION 'UnauthorizedHostActionError: Host cannot kick themselves via radio revoke.';
    END IF;

    -- Do not allow host to disconnect an active member via API without DB removal
    IF EXISTS (
      SELECT 1 FROM public.room_members
      WHERE room_id = p_room_id AND user_id = p_target_user_id
    ) THEN
      RAISE EXCEPTION 'TargetStillMemberError: Target user is still an active room member in PostgreSQL.';
    END IF;

    RETURN jsonb_build_object(
      'authorized', true,
      'action', 'kick_member',
      'room_id', v_room.id,
      'room_status', v_room.status,
      'participant_identity', v_room.id::text || ':' || p_target_user_id::text
    );
  END IF;

  IF v_room.status IS DISTINCT FROM 'closed' THEN
    RAISE EXCEPTION 'RoomStillActiveError: Room must be closed in PostgreSQL before closing LiveKit room.';
  END IF;

  RETURN jsonb_build_object(
    'authorized', true,
    'action', 'close_room',
    'room_id', v_room.id,
    'room_status', v_room.status
  );
END;
$$;

-- 3. Verify Voluntary Leave / Last-Member Closure Revocation
CREATE OR REPLACE FUNCTION public.verify_radio_self_leave_revocation(
  p_room_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_user_id UUID;
  v_room RECORD;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_room
  FROM public.rooms
  WHERE id = p_room_id
  FOR SHARE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'authorized', true,
      'room_id', p_room_id,
      'room_status', 'closed',
      'participant_identity', p_room_id::text || ':' || v_user_id::text
    );
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.room_members
    WHERE room_id = p_room_id AND user_id = v_user_id
  ) THEN
    RAISE EXCEPTION 'StillMemberError: Active member cannot revoke self before leaving database room.';
  END IF;

  RETURN jsonb_build_object(
    'authorized', true,
    'room_id', v_room.id,
    'room_status', v_room.status,
    'participant_identity', v_room.id::text || ':' || v_user_id::text
  );
END;
$$;

-- 4. Authoritative Active Radio Roster for Server-Side Drift Reconciliation
CREATE OR REPLACE FUNCTION public.get_active_radio_roster(
  p_room_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_user_id UUID;
  v_room RECORD;
  v_identities JSONB;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_room
  FROM public.rooms
  WHERE id = p_room_id
  FOR SHARE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'room_id', p_room_id,
      'room_status', 'closed',
      'active_identities', '[]'::jsonb
    );
  END IF;

  IF v_room.status = 'closed' THEN
    RETURN jsonb_build_object(
      'room_id', v_room.id,
      'room_status', 'closed',
      'active_identities', '[]'::jsonb
    );
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.room_kicked_users
    WHERE room_id = p_room_id AND user_id = v_user_id
  ) THEN
    RAISE EXCEPTION 'MemberRemovedError: You were removed from this convoy by the host.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.room_members
    WHERE room_id = p_room_id AND user_id = v_user_id
  ) THEN
    RAISE EXCEPTION 'UnauthorizedRadioActionError: Active membership is required.';
  END IF;

  SELECT COALESCE(
    jsonb_agg(p_room_id::text || ':' || user_id::text),
    '[]'::jsonb
  ) INTO v_identities
  FROM public.room_members
  WHERE room_id = p_room_id;

  RETURN jsonb_build_object(
    'room_id', v_room.id,
    'room_status', v_room.status,
    'active_identities', v_identities
  );
END;
$$;

REVOKE ALL ON FUNCTION public.verify_radio_host_revoke FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.verify_radio_host_revoke TO authenticated;

REVOKE ALL ON FUNCTION public.verify_radio_self_leave_revocation FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.verify_radio_self_leave_revocation TO authenticated;

REVOKE ALL ON FUNCTION public.get_active_radio_roster FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_active_radio_roster TO authenticated;
