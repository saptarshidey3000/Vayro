-- ==============================================================================
-- VAYRO Migration: Phase 07.1 — Location Security, Cleanup & Sync Hardening
-- ==============================================================================
--
-- Audit Remediation Summary:
-- 1. Removed-member rejoin prevention: tracks host-kicked (room_id, user_id)
--    pairs in private table `public.room_kicked_users` (zero client privileges)
--    so removed members cannot automatically or manually rejoin via RPC/reload.
-- 2. Closed-room terminal lifecycle: `update_room_settings` locks the room row
--    (`FOR UPDATE`) and forbids modifying or reopening a closed room;
--    `purge_locations_on_room_close()` purges locations on close AND defensively
--    if a room transitions out of closed status.
-- 3. Concurrent write-skew & stale-GPS protection: `upsert_member_location_atomic`
--    acquires `FOR KEY SHARE` on `public.rooms` (serializing against closure),
--    rejects replays older than 5 minutes, and prevents delayed out-of-order
--    writes from overwriting newer `recorded_at` coordinates.
-- 4. All existing Phase 05.3, 06.1, and 07 table locks, RLS policies, and
--    function grants remain strictly enforced.
-- ==============================================================================

-- 1. Private table tracking host-removed members per room (server-side RPC access only)
CREATE TABLE IF NOT EXISTS public.room_kicked_users (
  room_id UUID NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  user_id UUID NOT NULL,
  kicked_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (room_id, user_id)
);

ALTER TABLE public.room_kicked_users ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.room_kicked_users FROM PUBLIC, anon, authenticated;

-- 2. Harden `remove_member_atomic` to persist kick block & verify active room
CREATE OR REPLACE FUNCTION public.remove_member_atomic(
  p_room_id UUID,
  p_target_user_id UUID
)
RETURNS VOID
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
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Room not found.';
  END IF;

  IF v_room.status = 'closed' THEN
    RAISE EXCEPTION 'RoomClosedError: Cannot modify membership of a closed convoy room.';
  END IF;

  IF v_room.host_user_id <> v_user_id THEN
    RAISE EXCEPTION 'UnauthorizedHostActionError: Only the convoy host can remove a crew member.';
  END IF;

  IF p_target_user_id = v_user_id THEN
    RAISE EXCEPTION 'Host cannot kick themselves. Use leave convoy instead.';
  END IF;

  INSERT INTO public.room_kicked_users (room_id, user_id)
  VALUES (p_room_id, p_target_user_id)
  ON CONFLICT (room_id, user_id) DO UPDATE SET kicked_at = now();

  -- Deletes membership and cascades immediately to public.member_locations
  -- via fk_member_locations_member ON DELETE CASCADE, while
  -- trg_notify_room_membership_change updates public.rooms sync_version.
  DELETE FROM public.room_members
  WHERE room_id = p_room_id AND user_id = p_target_user_id;
END;
$$;

-- 3. Harden `join_room_atomic` to block previously removed members from rejoining
CREATE OR REPLACE FUNCTION public.join_room_atomic(
  p_code TEXT,
  p_guest_id TEXT,
  p_display_name TEXT,
  p_callsign TEXT,
  p_vehicle_type TEXT,
  p_vehicle_label TEXT DEFAULT NULL,
  p_avatar_color TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_user_id UUID;
  v_room RECORD;
  v_existing_member RECORD;
  v_member_count INTEGER;
  v_new_member RECORD;
  v_has_lead BOOLEAN;
  v_role TEXT;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required. Active anonymous session missing.';
  END IF;

  SELECT * INTO v_room
  FROM public.rooms
  WHERE code = upper(trim(p_code))
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'RoomNotFoundError: Convoy room with code "%" could not be found.', p_code;
  END IF;

  IF v_room.status = 'closed' THEN
    RAISE EXCEPTION 'RoomClosedError: This convoy room has concluded or been closed.';
  END IF;

  -- Prevent kicked users from rejoining automatically or manually
  IF EXISTS (
    SELECT 1 FROM public.room_kicked_users
    WHERE room_id = v_room.id AND user_id = v_user_id
  ) THEN
    RAISE EXCEPTION 'MemberRemovedError: You were removed from this convoy by the host and cannot rejoin.';
  END IF;

  -- Check if already a member
  SELECT * INTO v_existing_member
  FROM public.room_members
  WHERE room_id = v_room.id AND user_id = v_user_id;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'room', row_to_json(v_room),
      'member', row_to_json(v_existing_member),
      'already_member', true
    );
  END IF;

  -- Verify room capacity
  SELECT count(*) INTO v_member_count
  FROM public.room_members
  WHERE room_id = v_room.id;

  IF v_member_count >= v_room.max_members THEN
    RAISE EXCEPTION 'RoomFullError: This convoy has reached its maximum capacity of % vehicles.', v_room.max_members;
  END IF;

  -- Determine role: if room currently has no lead, assign lead, else member
  SELECT EXISTS (
    SELECT 1 FROM public.room_members
    WHERE room_id = v_room.id AND role = 'lead'
  ) INTO v_has_lead;

  v_role := CASE WHEN v_has_lead THEN 'member' ELSE 'lead' END;

  INSERT INTO public.room_members (
    room_id,
    user_id,
    guest_id,
    display_name,
    callsign,
    vehicle_type,
    vehicle_label,
    avatar_color,
    role,
    is_host,
    readiness
  ) VALUES (
    v_room.id,
    v_user_id,
    trim(p_guest_id),
    trim(p_display_name),
    trim(p_callsign),
    p_vehicle_type,
    NULLIF(trim(p_vehicle_label), ''),
    p_avatar_color,
    v_role,
    false,
    'not_ready'
  )
  RETURNING * INTO v_new_member;

  RETURN jsonb_build_object(
    'room', row_to_json(v_room),
    'member', row_to_json(v_new_member),
    'already_member', false
  );
END;
$$;

-- 4. Update `get_room_by_code_public` so removed callers detect removal on reload
CREATE OR REPLACE FUNCTION public.get_room_by_code_public(
  p_code TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_room RECORD;
  v_member_count INTEGER;
  v_caller_uid UUID;
  v_is_removed BOOLEAN := false;
BEGIN
  SELECT * INTO v_room
  FROM public.rooms
  WHERE code = upper(trim(p_code));

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT count(*) INTO v_member_count
  FROM public.room_members
  WHERE room_id = v_room.id;

  v_caller_uid := auth.uid();
  IF v_caller_uid IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1 FROM public.room_kicked_users
      WHERE room_id = v_room.id AND user_id = v_caller_uid
    ) INTO v_is_removed;
  END IF;

  RETURN jsonb_build_object(
    'id', v_room.id,
    'code', v_room.code,
    'name', v_room.name,
    'description', v_room.description,
    'convoy_type', v_room.convoy_type,
    'status', v_room.status,
    'max_members', v_room.max_members,
    'member_count', v_member_count,
    'is_removed', v_is_removed,
    'created_at', v_room.created_at,
    'updated_at', v_room.updated_at
  );
END;
$$;

-- 5. Harden `update_room_settings` to enforce terminal closure & lock room row
CREATE OR REPLACE FUNCTION public.update_room_settings(
  p_room_id UUID,
  p_name TEXT DEFAULT NULL,
  p_description TEXT DEFAULT NULL,
  p_max_members INTEGER DEFAULT NULL,
  p_status TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_user_id UUID;
  v_room RECORD;
  v_member_count INTEGER;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_room
  FROM public.rooms
  WHERE id = p_room_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'RoomNotFoundError: Convoy room not found.';
  END IF;

  IF v_room.host_user_id <> v_user_id THEN
    RAISE EXCEPTION 'UnauthorizedHostActionError: Only the convoy host is authorized to modify room settings.';
  END IF;

  IF v_room.status = 'closed' THEN
    RAISE EXCEPTION 'RoomClosedError: Closed convoy rooms cannot be modified or reopened.';
  END IF;

  IF p_status IS NOT NULL AND p_status NOT IN ('active', 'closed') THEN
    RAISE EXCEPTION 'Invalid room status.';
  END IF;

  IF p_max_members IS NOT NULL THEN
    IF p_max_members < 2 OR p_max_members > 20 THEN
      RAISE EXCEPTION 'Max members must be between 2 and 20.';
    END IF;
    SELECT count(*) INTO v_member_count
    FROM public.room_members
    WHERE room_id = p_room_id;

    IF p_max_members < v_member_count THEN
      RAISE EXCEPTION 'Max members cannot be reduced below current member count.';
    END IF;
  END IF;

  UPDATE public.rooms
  SET
    name = COALESCE(NULLIF(trim(p_name), ''), name),
    description = CASE WHEN p_description IS NOT NULL THEN NULLIF(trim(p_description), '') ELSE description END,
    max_members = COALESCE(p_max_members, max_members),
    status = COALESCE(p_status, status),
    updated_at = now()
  WHERE id = p_room_id
  RETURNING * INTO v_room;

  RETURN row_to_json(v_room)::jsonb;
END;
$$;

-- 6. Harden `purge_locations_on_room_close` to purge on closure AND any reactivation edge case
CREATE OR REPLACE FUNCTION public.purge_locations_on_room_close()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF (NEW.status = 'closed' AND OLD.status IS DISTINCT FROM 'closed')
     OR (OLD.status = 'closed' AND NEW.status IS DISTINCT FROM 'closed') THEN
    DELETE FROM public.member_locations WHERE room_id = NEW.id;
  END IF;
  RETURN NEW;
END;
$$;

-- 7. Harden `upsert_member_location_atomic` against write-skew & out-of-order stale updates
CREATE OR REPLACE FUNCTION public.upsert_member_location_atomic(
  p_room_id UUID,
  p_latitude DOUBLE PRECISION,
  p_longitude DOUBLE PRECISION,
  p_accuracy DOUBLE PRECISION,
  p_heading DOUBLE PRECISION DEFAULT NULL,
  p_speed DOUBLE PRECISION DEFAULT NULL,
  p_recorded_at TIMESTAMPTZ DEFAULT now()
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
  v_location RECORD;
  v_safe_recorded_at TIMESTAMPTZ;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  -- Server-side numeric and coordinate bounds validation
  IF p_latitude IS NULL
     OR p_latitude = 'NaN'::double precision
     OR p_latitude = 'Infinity'::double precision
     OR p_latitude = '-Infinity'::double precision
     OR p_latitude < -90
     OR p_latitude > 90 THEN
    RAISE EXCEPTION 'InvalidCoordinateError: Latitude must be between -90 and 90.';
  END IF;

  IF p_longitude IS NULL
     OR p_longitude = 'NaN'::double precision
     OR p_longitude = 'Infinity'::double precision
     OR p_longitude = '-Infinity'::double precision
     OR p_longitude < -180
     OR p_longitude > 180 THEN
    RAISE EXCEPTION 'InvalidCoordinateError: Longitude must be between -180 and 180.';
  END IF;

  IF p_accuracy IS NULL
     OR p_accuracy = 'NaN'::double precision
     OR p_accuracy = 'Infinity'::double precision
     OR p_accuracy = '-Infinity'::double precision
     OR p_accuracy < 0
     OR p_accuracy > 5000 THEN
    RAISE EXCEPTION 'InvalidCoordinateError: Accuracy must be between 0 and 5000 metres.';
  END IF;

  IF p_heading IS NOT NULL AND (
     p_heading = 'NaN'::double precision
     OR p_heading = 'Infinity'::double precision
     OR p_heading = '-Infinity'::double precision
     OR p_heading < 0
     OR p_heading > 360
  ) THEN
    RAISE EXCEPTION 'InvalidCoordinateError: Heading must be between 0 and 360 degrees.';
  END IF;

  IF p_speed IS NOT NULL AND (
     p_speed = 'NaN'::double precision
     OR p_speed = 'Infinity'::double precision
     OR p_speed = '-Infinity'::double precision
     OR p_speed < 0
     OR p_speed > 150
  ) THEN
    RAISE EXCEPTION 'InvalidCoordinateError: Speed must be between 0 and 150 m/s.';
  END IF;

  -- Lock parent room row with FOR KEY SHARE so concurrent room closure serializes cleanly
  SELECT * INTO v_room
  FROM public.rooms
  WHERE id = p_room_id
  FOR KEY SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'RoomNotFoundError: Convoy room not found.';
  END IF;

  IF v_room.status = 'closed' THEN
    RAISE EXCEPTION 'RoomClosedError: This convoy room has concluded or been closed.';
  END IF;

  -- Verify active membership strictly from auth.uid()
  SELECT * INTO v_member
  FROM public.room_members
  WHERE room_id = p_room_id AND user_id = v_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'UnauthorizedLocationActionError: Active membership in this convoy is required to share location.';
  END IF;

  -- Clamp slight future clock skew and reject stale location replays older than 5 minutes
  v_safe_recorded_at := LEAST(COALESCE(p_recorded_at, now()), now() + interval '5 seconds');
  IF v_safe_recorded_at < now() - interval '5 minutes' THEN
    RAISE EXCEPTION 'StaleCoordinateError: Location reading is older than the allowed transmission window.';
  END IF;

  INSERT INTO public.member_locations (
    room_id,
    member_id,
    user_id,
    guest_id,
    latitude,
    longitude,
    accuracy,
    heading,
    speed,
    is_sharing,
    recorded_at,
    updated_at
  ) VALUES (
    p_room_id,
    v_member.id,
    v_user_id,
    v_member.guest_id,
    p_latitude,
    p_longitude,
    p_accuracy,
    p_heading,
    p_speed,
    true,
    v_safe_recorded_at,
    now()
  )
  ON CONFLICT (room_id, user_id)
  DO UPDATE SET
    member_id = EXCLUDED.member_id,
    guest_id = EXCLUDED.guest_id,
    latitude = EXCLUDED.latitude,
    longitude = EXCLUDED.longitude,
    accuracy = EXCLUDED.accuracy,
    heading = EXCLUDED.heading,
    speed = EXCLUDED.speed,
    is_sharing = true,
    recorded_at = EXCLUDED.recorded_at,
    updated_at = now()
  WHERE public.member_locations.is_sharing = false
     OR public.member_locations.recorded_at <= EXCLUDED.recorded_at
  RETURNING * INTO v_location;

  -- If an out-of-order delayed packet arrived older than stored location, return newer stored row untouched
  IF NOT FOUND THEN
    SELECT * INTO v_location
    FROM public.member_locations
    WHERE room_id = p_room_id AND user_id = v_user_id;
  END IF;

  RETURN row_to_json(v_location)::jsonb;
END;
$$;

-- 8. Explicit Function Execution Grants & Revocations
REVOKE ALL ON FUNCTION public.purge_locations_on_room_close FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.remove_member_atomic FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.remove_member_atomic TO authenticated;

REVOKE ALL ON FUNCTION public.join_room_atomic FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.join_room_atomic TO authenticated;

REVOKE ALL ON FUNCTION public.update_room_settings FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_room_settings TO authenticated;

REVOKE ALL ON FUNCTION public.upsert_member_location_atomic FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.upsert_member_location_atomic TO authenticated;

REVOKE ALL ON FUNCTION public.get_room_by_code_public FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_room_by_code_public TO anon, authenticated;
