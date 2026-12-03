-- ==============================================================================
-- VAYRO Migration: Phase 07.1.1 — Room Row Locking Fix (FOR SHARE)
-- ==============================================================================
--
-- Root Cause in Migration 8 (20261129000008):
--   `upsert_member_location_atomic` used `SELECT ... FOR KEY SHARE` on
--   `public.rooms`. In PostgreSQL, `FOR KEY SHARE` does NOT conflict with
--   `FOR NO KEY UPDATE`, which is the lock mode acquired by `UPDATE` statements
--   modifying only non-key columns such as `rooms.status`.
--
-- Fix:
--   Acquire `SELECT * INTO v_room FROM public.rooms WHERE id = p_room_id FOR SHARE;`
--   before checking `v_room.status`.
--   - `FOR SHARE` conflicts with BOTH `FOR NO KEY UPDATE` and `FOR UPDATE`,
--     serializing concurrent room-status closure updates in both orderings.
--   - `FOR SHARE` remains compatible with `FOR SHARE` and `FOR KEY SHARE`, so
--     multiple convoy drivers can still publish locations concurrently.
--   - Under PostgreSQL READ COMMITTED isolation, if closure commits first while
--     `SELECT ... FOR SHARE` is waiting, PostgreSQL re-fetches the updated
--     row and `v_room.status = 'closed'` immediately rejects the write.
-- ==============================================================================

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

  -- Lock parent room row with FOR SHARE (conflicts with FOR NO KEY UPDATE & FOR UPDATE,
  -- while remaining compatible with concurrent FOR SHARE location writers).
  SELECT * INTO v_room
  FROM public.rooms
  WHERE id = p_room_id
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'RoomNotFoundError: Convoy room not found.';
  END IF;

  -- Status check executes strictly AFTER acquiring FOR SHARE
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

-- Preserve strict execution grants
REVOKE ALL ON FUNCTION public.upsert_member_location_atomic FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.upsert_member_location_atomic TO authenticated;
