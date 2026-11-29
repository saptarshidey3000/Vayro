-- ==============================================================================
-- VAYRO Migration: Phase 05.2 — Critical Security Trigger Repair & Defense-in-Depth
-- ==============================================================================

-- 1. Redefine guard_member_role_changes()
-- CRITICAL FIX: The previous implementation used `current_user IN ('authenticated', 'anon')`.
-- In PostgreSQL, `current_user` inside a SECURITY DEFINER function returns the function owner
-- (e.g. 'postgres'), rendering that condition permanently false and allowing updates to pass.
--
-- FIX: We now use a transaction-scoped trusted context setting (`vayro.trusted_context`).
-- Only authorized internal database procedures (`update_member_role_atomic`, `leave_room_atomic`)
-- set this flag. Any direct UPDATE from client roles or unprivileged statements will fail.
CREATE OR REPLACE FUNCTION public.guard_member_role_changes()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_is_trusted TEXT;
BEGIN
  -- 1. Strictly enforce immutability of core foreign keys across all updates
  IF (NEW.user_id IS DISTINCT FROM OLD.user_id) OR (NEW.room_id IS DISTINCT FROM OLD.room_id) THEN
    RAISE EXCEPTION 'Unauthorized: user_id and room_id are strictly immutable.';
  END IF;

  -- 2. Guard role and is_host against unauthorized elevation / tampering
  IF (NEW.is_host IS DISTINCT FROM OLD.is_host) OR (NEW.role IS DISTINCT FROM OLD.role) THEN
    v_is_trusted := coalesce(nullif(current_setting('vayro.trusted_context', true), ''), 'false');
    IF v_is_trusted <> 'true' THEN
      RAISE EXCEPTION 'Unauthorized: Convoy member roles and host leadership can only be modified via authorized convoy operations.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- Ensure the trigger is bound to BEFORE UPDATE on room_members
DROP TRIGGER IF EXISTS trg_guard_member_role_changes ON public.room_members;
CREATE TRIGGER trg_guard_member_role_changes
  BEFORE UPDATE ON public.room_members
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_member_role_changes();

-- 2. Update update_member_role_atomic to establish trusted context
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

  -- Activate trusted context for this transaction to allow role mutation
  PERFORM set_config('vayro.trusted_context', 'true', true);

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

-- 3. Update leave_room_atomic to establish trusted context for host reassignment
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

    -- Activate trusted context to permit host/lead elevation on next_host
    PERFORM set_config('vayro.trusted_context', 'true', true);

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

-- 4. Defense-in-Depth Layer: Drop Permissive Direct UPDATE Policy on room_members
-- Direct table updates by clients are unnecessary because all mutations are handled
-- by atomic stored procedures.
DROP POLICY IF EXISTS "Users can update their own member record" ON public.room_members;

-- 5. Defense-in-Depth Layer: Revoke Direct Table UPDATE from client roles
REVOKE UPDATE ON public.room_members FROM authenticated, anon;
REVOKE UPDATE ON public.rooms FROM authenticated, anon;

-- Explicitly ensure authenticated users can execute the authorized RPCs
GRANT EXECUTE ON FUNCTION public.update_member_role_atomic TO authenticated;
GRANT EXECUTE ON FUNCTION public.leave_room_atomic TO authenticated;
