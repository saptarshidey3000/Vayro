-- ==============================================================================
-- VAYRO Migration: Phase 05 — Rooms, Members & Secure Convoy Operations
-- ==============================================================================

-- 1. Create Rooms Table
CREATE TABLE IF NOT EXISTS public.rooms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT,
  convoy_type TEXT NOT NULL DEFAULT 'car',
  max_members INTEGER NOT NULL DEFAULT 10,
  status TEXT NOT NULL DEFAULT 'active',
  host_user_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT valid_convoy_type CHECK (convoy_type IN ('car', 'motorcycle', 'mixed', 'roadtrip')),
  CONSTRAINT valid_status CHECK (status IN ('active', 'closed')),
  CONSTRAINT valid_max_members CHECK (max_members >= 2 AND max_members <= 20),
  CONSTRAINT valid_name_length CHECK (length(trim(name)) >= 3 AND length(trim(name)) <= 40)
);

-- Indexes for rapid lookup
CREATE INDEX IF NOT EXISTS idx_rooms_code ON public.rooms(code);
CREATE INDEX IF NOT EXISTS idx_rooms_status ON public.rooms(status);
CREATE INDEX IF NOT EXISTS idx_rooms_host_user_id ON public.rooms(host_user_id);

-- 2. Create Room Members Table
CREATE TABLE IF NOT EXISTS public.room_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  user_id UUID NOT NULL,
  guest_id TEXT NOT NULL,
  display_name TEXT NOT NULL,
  callsign TEXT NOT NULL,
  vehicle_type TEXT NOT NULL DEFAULT 'car',
  vehicle_label TEXT,
  avatar_color TEXT,
  role TEXT NOT NULL DEFAULT 'member',
  is_host BOOLEAN NOT NULL DEFAULT false,
  readiness TEXT NOT NULL DEFAULT 'not_ready',
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT unique_member_per_room UNIQUE (room_id, user_id),
  CONSTRAINT valid_role CHECK (role IN ('host', 'lead', 'tail', 'member')),
  CONSTRAINT valid_readiness CHECK (readiness IN ('ready', 'not_ready')),
  CONSTRAINT valid_vehicle_type CHECK (vehicle_type IN ('car', 'motorcycle', 'other', 'suv', 'truck', 'lead'))
);

CREATE INDEX IF NOT EXISTS idx_room_members_room_id ON public.room_members(room_id);
CREATE INDEX IF NOT EXISTS idx_room_members_user_id ON public.room_members(user_id);
CREATE INDEX IF NOT EXISTS idx_room_members_joined_at ON public.room_members(room_id, joined_at);

-- 3. Enable Row Level Security
ALTER TABLE public.rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_members ENABLE ROW LEVEL SECURITY;

-- 4. Non-recursive RLS Policies for Rooms
DROP POLICY IF EXISTS "Members can view their room" ON public.rooms;
CREATE POLICY "Members can view their room"
  ON public.rooms
  FOR SELECT
  TO authenticated
  USING (
    id IN (
      SELECT rm.room_id FROM public.room_members rm
      WHERE rm.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Host can update their room" ON public.rooms;
CREATE POLICY "Host can update their room"
  ON public.rooms
  FOR UPDATE
  TO authenticated
  USING (host_user_id = auth.uid())
  WITH CHECK (host_user_id = auth.uid());

-- 5. Non-recursive RLS Policies for Room Members
DROP POLICY IF EXISTS "Members can view other members in their room" ON public.room_members;
CREATE POLICY "Members can view other members in their room"
  ON public.room_members
  FOR SELECT
  TO authenticated
  USING (
    room_id IN (
      SELECT rm.room_id FROM public.room_members rm
      WHERE rm.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Users can update their own member record" ON public.room_members;
CREATE POLICY "Users can update their own member record"
  ON public.room_members
  FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Users can delete own record or host can remove members" ON public.room_members;
CREATE POLICY "Users can delete own record or host can remove members"
  ON public.room_members
  FOR DELETE
  TO authenticated
  USING (
    user_id = auth.uid()
    OR room_id IN (
      SELECT r.id FROM public.rooms r
      WHERE r.host_user_id = auth.uid()
    )
  );

-- ==============================================================================
-- 6. Atomic Stored Procedures / RPCs (SECURITY DEFINER)
-- ==============================================================================

-- A. Create Room with Host Member Atomically
CREATE OR REPLACE FUNCTION public.create_room_with_host(
  p_code TEXT,
  p_name TEXT,
  p_description TEXT,
  p_convoy_type TEXT,
  p_max_members INTEGER,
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
  v_member RECORD;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required. Active anonymous session missing.';
  END IF;

  IF length(trim(p_name)) < 3 OR length(trim(p_name)) > 40 THEN
    RAISE EXCEPTION 'Room name must be between 3 and 40 characters.';
  END IF;

  IF p_max_members < 2 OR p_max_members > 20 THEN
    RAISE EXCEPTION 'Max members must be between 2 and 20.';
  END IF;

  -- 1. Insert Room
  INSERT INTO public.rooms (
    code,
    name,
    description,
    convoy_type,
    max_members,
    status,
    host_user_id
  ) VALUES (
    upper(trim(p_code)),
    trim(p_name),
    NULLIF(trim(p_description), ''),
    p_convoy_type,
    p_max_members,
    'active',
    v_user_id
  )
  RETURNING * INTO v_room;

  -- 2. Insert Creator as Host & Lead Member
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
    'lead',
    true,
    'ready'
  )
  RETURNING * INTO v_member;

  RETURN jsonb_build_object(
    'room', row_to_json(v_room),
    'member', row_to_json(v_member)
  );
END;
$$;

-- B. Join Room Atomically with Capacity Lock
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

  -- Lock room row to serialize concurrent joins and enforce capacity limit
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

  -- Insert member record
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

-- C. Leave Room Atomically with Deterministic Host Transfer
CREATE OR REPLACE FUNCTION public.leave_room_atomic(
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
  v_remaining_count INTEGER;
  v_next_host RECORD;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  -- Lock room
  SELECT * INTO v_room
  FROM public.rooms
  WHERE id = p_room_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('room_closed', true);
  END IF;

  -- Remove leaving member
  DELETE FROM public.room_members
  WHERE room_id = p_room_id AND user_id = v_user_id;

  -- Count remaining members
  SELECT count(*) INTO v_remaining_count
  FROM public.room_members
  WHERE room_id = p_room_id;

  IF v_remaining_count = 0 THEN
    -- If room is now empty, mark room as closed
    UPDATE public.rooms
    SET status = 'closed', updated_at = now()
    WHERE id = p_room_id;

    RETURN jsonb_build_object('room_closed', true);
  END IF;

  -- If departing user was host, transfer ownership to the earliest joined remaining member
  IF v_room.host_user_id = v_user_id THEN
    SELECT * INTO v_next_host
    FROM public.room_members
    WHERE room_id = p_room_id
    ORDER BY joined_at ASC
    LIMIT 1;

    UPDATE public.rooms
    SET host_user_id = v_next_host.user_id, updated_at = now()
    WHERE id = p_room_id;

    UPDATE public.room_members
    SET is_host = true, role = 'lead'
    WHERE id = v_next_host.id;

    RETURN jsonb_build_object(
      'room_closed', false,
      'new_host_user_id', v_next_host.user_id,
      'new_host_guest_id', v_next_host.guest_id
    );
  END IF;

  RETURN jsonb_build_object('room_closed', false);
END;
$$;

-- D. Update Room Settings (Host Only)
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
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_room
  FROM public.rooms
  WHERE id = p_room_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'RoomNotFoundError: Convoy room not found.';
  END IF;

  IF v_room.host_user_id <> v_user_id THEN
    RAISE EXCEPTION 'UnauthorizedHostActionError: Only the convoy host is authorized to modify room settings.';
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

-- E. Update Member Readiness Atomically
CREATE OR REPLACE FUNCTION public.update_member_readiness_atomic(
  p_room_id UUID,
  p_readiness TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_user_id UUID;
  v_member RECORD;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF p_readiness NOT IN ('ready', 'not_ready') THEN
    RAISE EXCEPTION 'Invalid readiness state.';
  END IF;

  UPDATE public.room_members
  SET readiness = p_readiness
  WHERE room_id = p_room_id AND user_id = v_user_id
  RETURNING * INTO v_member;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Member not found in room.';
  END IF;

  RETURN row_to_json(v_member)::jsonb;
END;
$$;

-- F. Update Member Role Atomically (Host Only)
CREATE OR REPLACE FUNCTION public.update_member_role_atomic(
  p_room_id UUID,
  p_target_user_id UUID,
  p_role TEXT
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

  SELECT * INTO v_room FROM public.rooms WHERE id = p_room_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Room not found.'; END IF;

  IF v_room.host_user_id <> v_user_id THEN
    RAISE EXCEPTION 'UnauthorizedHostActionError: Only the convoy host can assign member roles.';
  END IF;

  IF p_role NOT IN ('lead', 'tail', 'member') THEN
    RAISE EXCEPTION 'Invalid role: %', p_role;
  END IF;

  -- If assigning lead, demote any previous non-host lead to member
  IF p_role = 'lead' THEN
    UPDATE public.room_members
    SET role = 'member'
    WHERE room_id = p_room_id AND role = 'lead' AND user_id <> p_target_user_id;
  END IF;

  UPDATE public.room_members
  SET role = p_role
  WHERE room_id = p_room_id AND user_id = p_target_user_id
  RETURNING * INTO v_member;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target member not found in convoy room.';
  END IF;

  RETURN row_to_json(v_member)::jsonb;
END;
$$;

-- G. Remove Member Atomically (Host Only)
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

  SELECT * INTO v_room FROM public.rooms WHERE id = p_room_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Room not found.'; END IF;

  IF v_room.host_user_id <> v_user_id THEN
    RAISE EXCEPTION 'UnauthorizedHostActionError: Only the convoy host can remove a crew member.';
  END IF;

  IF p_target_user_id = v_user_id THEN
    RAISE EXCEPTION 'Host cannot kick themselves. Use leave convoy instead.';
  END IF;

  DELETE FROM public.room_members
  WHERE room_id = p_room_id AND user_id = p_target_user_id;
END;
$$;

-- H. Public Room Lookup by Code (Safe Pre-Join Verification)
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

  RETURN jsonb_build_object(
    'id', v_room.id,
    'code', v_room.code,
    'name', v_room.name,
    'description', v_room.description,
    'convoy_type', v_room.convoy_type,
    'status', v_room.status,
    'max_members', v_room.max_members,
    'member_count', v_member_count,
    'created_at', v_room.created_at,
    'updated_at', v_room.updated_at
  );
END;
$$;
