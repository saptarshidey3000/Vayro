-- ==============================================================================
-- VAYRO Migration: Phase 07 — Live Convoy Location Sharing & Spatial Security
-- ==============================================================================
--
-- Security & Transport Architecture:
-- 1. Single-Row-Per-Member Latest State (NO location history stored).
-- 2. Composite Foreign Key to public.room_members(room_id, user_id) ON DELETE CASCADE
--    guarantees location records automatically vanish upon leave or host removal.
-- 3. Direct INSERT, UPDATE, DELETE revoked from authenticated, anon, and PUBLIC.
--    All writes go through SECURITY DEFINER RPCs deriving user_id from auth.uid().
-- 4. SELECT restricted strictly to active members of active rooms via RLS.
-- 5. Stopping location sharing scrubs coordinates to NULL and sets is_sharing = false
--    so clients receive RLS-protected UPDATE events without relying on DELETE events.
-- ==============================================================================

-- 1. Create member_locations table
CREATE TABLE IF NOT EXISTS public.member_locations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  member_id UUID NOT NULL,
  user_id UUID NOT NULL,
  guest_id TEXT NOT NULL,
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  accuracy DOUBLE PRECISION,
  heading DOUBLE PRECISION,
  speed DOUBLE PRECISION,
  is_sharing BOOLEAN NOT NULL DEFAULT true,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT unique_location_per_member_room UNIQUE (room_id, user_id),
  CONSTRAINT fk_member_locations_member
    FOREIGN KEY (room_id, user_id)
    REFERENCES public.room_members(room_id, user_id)
    ON DELETE CASCADE,
  CONSTRAINT valid_sharing_coordinates CHECK (
    (is_sharing = false AND latitude IS NULL AND longitude IS NULL)
    OR (
      is_sharing = true
      AND latitude IS NOT NULL AND latitude >= -90 AND latitude <= 90
      AND longitude IS NOT NULL AND longitude >= -180 AND longitude <= 180
    )
  ),
  CONSTRAINT valid_accuracy CHECK (accuracy IS NULL OR (accuracy >= 0 AND accuracy <= 5000)),
  CONSTRAINT valid_heading CHECK (heading IS NULL OR (heading >= 0 AND heading <= 360)),
  CONSTRAINT valid_speed CHECK (speed IS NULL OR (speed >= 0 AND speed <= 150))
);

CREATE INDEX IF NOT EXISTS idx_member_locations_room_id ON public.member_locations(room_id);
CREATE INDEX IF NOT EXISTS idx_member_locations_sharing ON public.member_locations(room_id, is_sharing);

-- 2. Enable RLS & Lock Down Direct Table Privileges
ALTER TABLE public.member_locations ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.member_locations FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.member_locations FROM authenticated, anon, PUBLIC;
GRANT SELECT ON public.member_locations TO authenticated;

-- Members may read locations ONLY for active rooms they belong to
DROP POLICY IF EXISTS "Members can view active convoy locations" ON public.member_locations;
CREATE POLICY "Members can view active convoy locations"
  ON public.member_locations
  FOR SELECT
  TO authenticated
  USING (
    room_id IN (SELECT public.get_auth_user_room_ids())
    AND EXISTS (
      SELECT 1 FROM public.rooms r
      WHERE r.id = room_id AND r.status = 'active'
    )
  );

-- 3. Purge all room locations automatically when a room closes
CREATE OR REPLACE FUNCTION public.purge_locations_on_room_close()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF NEW.status = 'closed' AND OLD.status IS DISTINCT FROM 'closed' THEN
    DELETE FROM public.member_locations WHERE room_id = NEW.id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_purge_locations_on_room_close ON public.rooms;
CREATE TRIGGER trg_purge_locations_on_room_close
  AFTER UPDATE ON public.rooms
  FOR EACH ROW
  EXECUTE FUNCTION public.purge_locations_on_room_close();

REVOKE ALL ON FUNCTION public.purge_locations_on_room_close FROM PUBLIC, anon, authenticated;

-- 4. Atomic Upsert Member Location RPC (Derives identity strictly from auth.uid())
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

  -- Verify active room
  SELECT * INTO v_room FROM public.rooms WHERE id = p_room_id;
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

  v_safe_recorded_at := LEAST(COALESCE(p_recorded_at, now()), now() + interval '30 seconds');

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
  RETURNING * INTO v_location;

  RETURN row_to_json(v_location)::jsonb;
END;
$$;

-- 5. Atomic Stop-Sharing / Scrub Location RPC
-- Sets is_sharing = false and scrubs coordinates to NULL so RLS-gated
-- UPDATE events notify remaining members without relying on DELETE events.
CREATE OR REPLACE FUNCTION public.clear_member_location_atomic(
  p_room_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_user_id UUID;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  UPDATE public.member_locations
  SET
    latitude = NULL,
    longitude = NULL,
    accuracy = NULL,
    heading = NULL,
    speed = NULL,
    is_sharing = false,
    updated_at = now()
  WHERE room_id = p_room_id AND user_id = v_user_id;
END;
$$;

-- 6. Function Execution Grants
REVOKE ALL ON FUNCTION public.upsert_member_location_atomic FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.upsert_member_location_atomic TO authenticated;

REVOKE ALL ON FUNCTION public.clear_member_location_atomic FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.clear_member_location_atomic TO authenticated;

-- 7. Publish member_locations for RLS-gated INSERT / UPDATE Realtime sync
ALTER TABLE public.member_locations REPLICA IDENTITY DEFAULT;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'member_locations'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.member_locations;
    END IF;
  END IF;
END $$;
