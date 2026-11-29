-- ==============================================================================
-- VAYRO Migration: Phase 05.3 — PostgreSQL Security Boundary Hardening
-- ==============================================================================
--
-- Defense-in-Depth Architecture:
-- 1. Table & Column Privileges (Primary Wall):
--    All direct INSERT, UPDATE, DELETE revoked from authenticated, anon, and PUBLIC.
--    Clients cannot modify tables directly via PostgREST; any attempt fails at
--    SQL parse/permission check with 42501 before RLS or triggers are evaluated.
--
-- 2. Trigger Function Defined as SECURITY INVOKER with Dual Verification:
--    Previous trigger was SECURITY DEFINER, which switched current_user to 'postgres',
--    preventing reliable detection of client roles.
--    By switching to SECURITY INVOKER (the PostgreSQL default), current_user remains
--    'authenticated' or 'anon' when called directly, and 'postgres' when called inside
--    trusted SECURITY DEFINER stored procedures.
--    Dual check:
--      a) Rejects if current_user IN ('authenticated', 'anon')
--      b) Rejects if vayro.trusted_context <> 'true'
--    This completely immunizes the system against trusted-context spoofing and
--    connection pool leakage.
--
-- 3. Obsolete RLS Mutation Policies Removed:
--    Dropping obsolete client UPDATE and DELETE policies ensures zero residual
--    permissive paths exist even if table privileges were inadvertently granted.
-- ==============================================================================

-- 1. Redefine guard_member_role_changes() as SECURITY INVOKER with Dual Verification
CREATE OR REPLACE FUNCTION public.guard_member_role_changes()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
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
    -- Defense Check A: Direct caller role verification
    -- When invoked directly via PostgREST / client SQL, current_user is 'authenticated' or 'anon'.
    -- Reject all direct client role modifications unconditionally.
    IF current_user IN ('authenticated', 'anon') THEN
      RAISE EXCEPTION 'Unauthorized: Convoy member roles and host leadership cannot be modified directly by client roles.';
    END IF;

    -- Defense Check B: Transaction-scoped trusted context verification
    -- When invoked inside internal procedures (where current_user is 'postgres'),
    -- verify that the procedure explicitly activated the trusted context.
    v_is_trusted := coalesce(nullif(current_setting('vayro.trusted_context', true), ''), 'false');
    IF v_is_trusted <> 'true' THEN
      RAISE EXCEPTION 'Unauthorized: Convoy member roles and host leadership can only be modified via authorized convoy operations.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- Ensure trigger is active on public.room_members
DROP TRIGGER IF EXISTS trg_guard_member_role_changes ON public.room_members;
CREATE TRIGGER trg_guard_member_role_changes
  BEFORE UPDATE ON public.room_members
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_member_role_changes();

-- 2. Comprehensive Table Privilege Hardening (Zero Direct Client Mutations)
-- Revoke all table-level write operations from PUBLIC, anon, and authenticated.
REVOKE ALL ON public.rooms FROM PUBLIC, anon;
REVOKE ALL ON public.room_members FROM PUBLIC, anon;

REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.rooms FROM authenticated, anon, PUBLIC;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.room_members FROM authenticated, anon, PUBLIC;

-- Grant strictly read-only SELECT to authenticated (governed by RLS)
GRANT SELECT ON public.rooms TO authenticated;
GRANT SELECT ON public.room_members TO authenticated;

-- 3. Drop Remaining Obsolete Permissive Mutation RLS Policies
-- All mutations must pass through atomic stored procedures.
DROP POLICY IF EXISTS "Host can update their room" ON public.rooms;
DROP POLICY IF EXISTS "Users can update their own member record" ON public.room_members;
DROP POLICY IF EXISTS "Users can delete own record or host can remove members" ON public.room_members;

-- 4. Function Execution Grants & Revocations
REVOKE ALL ON FUNCTION public.guard_member_role_changes FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.guard_member_role_changes TO authenticated, postgres;

REVOKE ALL ON FUNCTION public.get_auth_user_room_ids FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_auth_user_room_ids TO authenticated, postgres;

REVOKE ALL ON FUNCTION public.create_room_with_host FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_room_with_host TO authenticated;

REVOKE ALL ON FUNCTION public.join_room_atomic FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.join_room_atomic TO authenticated;

REVOKE ALL ON FUNCTION public.leave_room_atomic FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.leave_room_atomic TO authenticated;

REVOKE ALL ON FUNCTION public.update_room_settings FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_room_settings TO authenticated;

REVOKE ALL ON FUNCTION public.update_member_readiness_atomic FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_member_readiness_atomic TO authenticated;

REVOKE ALL ON FUNCTION public.update_member_role_atomic FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_member_role_atomic TO authenticated;

REVOKE ALL ON FUNCTION public.remove_member_atomic FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.remove_member_atomic TO authenticated;

REVOKE ALL ON FUNCTION public.get_room_by_code_public FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_room_by_code_public TO anon, authenticated;
