-- ==============================================================================
-- VAYRO Migration: Phase 05.1 — RLS Security Hardening & Audit Fixes
-- ==============================================================================

-- 1. Helper Function to Prevent RLS Infinite Recursion
-- Marked SECURITY DEFINER and STABLE so it reads room_members without triggering
-- cyclical policy evaluation on the same table.
CREATE OR REPLACE FUNCTION public.get_auth_user_room_ids()
RETURNS SETOF UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT room_id FROM public.room_members WHERE user_id = auth.uid();
$$;

-- 2. Hardened Non-Recursive RLS Policies for Room Members
DROP POLICY IF EXISTS "Members can view other members in their room" ON public.room_members;
CREATE POLICY "Members can view other members in their room"
  ON public.room_members
  FOR SELECT
  TO authenticated
  USING (
    room_id IN (SELECT public.get_auth_user_room_ids())
  );

-- 3. Hardened Non-Recursive RLS Policies for Rooms
DROP POLICY IF EXISTS "Members can view their room" ON public.rooms;
CREATE POLICY "Members can view their room"
  ON public.rooms
  FOR SELECT
  TO authenticated
  USING (
    id IN (SELECT public.get_auth_user_room_ids())
  );

-- 4. Guard Trigger to Prevent Self-Promotion & Role Tampering via Direct Table Updates
-- Ensures is_host and role can only be altered by authorized internal procedures,
-- preventing malicious authenticated users from executing direct UPDATE calls.
CREATE OR REPLACE FUNCTION public.guard_member_role_changes()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Prevent direct elevation of role or host status by client roles
  IF (NEW.is_host IS DISTINCT FROM OLD.is_host) OR (NEW.role IS DISTINCT FROM OLD.role) THEN
    IF current_user IN ('authenticated', 'anon') THEN
      RAISE EXCEPTION 'Unauthorized: Convoy member roles and host leadership cannot be modified directly.';
    END IF;
  END IF;

  -- Prevent altering user_id or room_id of an established member record
  IF (NEW.user_id IS DISTINCT FROM OLD.user_id) OR (NEW.room_id IS DISTINCT FROM OLD.room_id) THEN
    IF current_user IN ('authenticated', 'anon') THEN
      RAISE EXCEPTION 'Unauthorized: user_id and room_id are immutable.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_member_role_changes ON public.room_members;
CREATE TRIGGER trg_guard_member_role_changes
  BEFORE UPDATE ON public.room_members
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_member_role_changes();

-- 5. Revoke Direct INSERT on Application Tables (Must use atomic RPCs)
-- Direct client inserts are forbidden to prevent bypassing capacity locks & validations
REVOKE INSERT ON public.rooms FROM authenticated, anon;
REVOKE INSERT ON public.room_members FROM authenticated, anon;

-- 6. Explicit Function Execution Grants & Revocations
-- Only authenticated users may invoke room mutation operations
REVOKE ALL ON FUNCTION public.create_room_with_host FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_room_with_host TO authenticated;

REVOKE ALL ON FUNCTION public.join_room_atomic FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.join_room_atomic TO authenticated;

REVOKE ALL ON FUNCTION public.leave_room_atomic FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.leave_room_atomic TO authenticated;

REVOKE ALL ON FUNCTION public.update_room_settings FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_room_settings TO authenticated;

REVOKE ALL ON FUNCTION public.update_member_readiness_atomic FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_member_readiness_atomic TO authenticated;

REVOKE ALL ON FUNCTION public.update_member_role_atomic FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_member_role_atomic TO authenticated;

REVOKE ALL ON FUNCTION public.remove_member_atomic FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.remove_member_atomic TO authenticated;

-- Public pre-join verification is accessible to anon and authenticated
GRANT EXECUTE ON FUNCTION public.get_room_by_code_public TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_auth_user_room_ids TO authenticated;
