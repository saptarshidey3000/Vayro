-- ==============================================================================
-- VAYRO Migration: Phase 06.1 — Realtime Security & DELETE-Event Hardening
-- ==============================================================================
--
-- Security Audit Remediation:
-- 1. Supabase Postgres Changes does NOT apply SELECT RLS policies to DELETE
--    events in the same manner as INSERT/UPDATE, and column filters on DELETE
--    events are unreliable without exposing full OLD rows across rooms.
-- 2. Publishing public.room_members with REPLICA IDENTITY FULL risked streaming
--    member profile columns in WAL payloads and relying on client-side filters.
--
-- Hardened Architecture:
-- 1. Remove public.room_members from the supabase_realtime publication entirely
--    and restore REPLICA IDENTITY DEFAULT on both tables.
-- 2. Add monotonic sync_version and last_event_type columns to public.rooms.
-- 3. Use atomic database triggers so every committed membership mutation
--    (join, leave, kick, readiness, role, host transfer) updates public.rooms
--    within the same transaction.
-- 4. Clients subscribe EXCLUSIVELY to authorized UPDATE events on public.rooms
--    (filtered by primary key id=eq.<room_id>).
-- 5. Supabase Realtime enforces the "Members can view their room" SELECT RLS
--    policy on every UPDATE event: non-members and removed members are blocked
--    at commit/delivery time because their room_members row no longer exists.
-- ==============================================================================

-- 1. Add synchronization metadata columns to public.rooms
ALTER TABLE public.rooms
  ADD COLUMN IF NOT EXISTS sync_version BIGINT NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS last_event_type TEXT NOT NULL DEFAULT 'room_created';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'valid_last_event_type'
  ) THEN
    ALTER TABLE public.rooms
      ADD CONSTRAINT valid_last_event_type CHECK (
        last_event_type IN (
          'room_created',
          'room_updated',
          'member_joined',
          'member_left',
          'member_readiness_changed',
          'member_role_changed',
          'host_changed',
          'room_closed'
        )
      );
  END IF;
END $$;

-- 2. Remove public.room_members from supabase_realtime & reset REPLICA IDENTITY
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime'
  ) THEN
    IF EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'room_members'
    ) THEN
      ALTER PUBLICATION supabase_realtime DROP TABLE public.room_members;
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'rooms'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.rooms;
    END IF;
  END IF;
END $$;

ALTER TABLE public.room_members REPLICA IDENTITY DEFAULT;
ALTER TABLE public.rooms REPLICA IDENTITY DEFAULT;

-- 3. Trigger on public.rooms (BEFORE UPDATE) to increment monotonic sync_version
--    and classify direct room configuration / host / closure updates.
CREATE OR REPLACE FUNCTION public.prepare_room_sync_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  NEW.sync_version := COALESCE(OLD.sync_version, 0) + 1;
  NEW.updated_at := now();

  IF NEW.status = 'closed' AND OLD.status IS DISTINCT FROM 'closed' THEN
    NEW.last_event_type := 'room_closed';
  ELSIF NEW.host_user_id IS DISTINCT FROM OLD.host_user_id THEN
    NEW.last_event_type := 'host_changed';
  ELSIF (
    NEW.name IS DISTINCT FROM OLD.name OR
    NEW.description IS DISTINCT FROM OLD.description OR
    NEW.max_members IS DISTINCT FROM OLD.max_members OR
    NEW.convoy_type IS DISTINCT FROM OLD.convoy_type OR
    NEW.status IS DISTINCT FROM OLD.status
  ) THEN
    NEW.last_event_type := 'room_updated';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prepare_room_sync_update ON public.rooms;
CREATE TRIGGER trg_prepare_room_sync_update
  BEFORE UPDATE ON public.rooms
  FOR EACH ROW
  EXECUTE FUNCTION public.prepare_room_sync_update();

-- 4. Trigger on public.room_members (AFTER INSERT OR UPDATE OR DELETE)
--    Atomically signals public.rooms within the same committed transaction so
--    authorized remaining members receive a strictly RLS-gated room UPDATE.
CREATE OR REPLACE FUNCTION public.notify_room_membership_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_room_id UUID;
  v_event_type TEXT;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_room_id := NEW.room_id;
    v_event_type := 'member_joined';
  ELSIF TG_OP = 'DELETE' THEN
    v_room_id := OLD.room_id;
    v_event_type := 'member_left';
  ELSIF TG_OP = 'UPDATE' THEN
    v_room_id := NEW.room_id;
    IF NEW.is_host IS DISTINCT FROM OLD.is_host THEN
      v_event_type := 'host_changed';
    ELSIF NEW.role IS DISTINCT FROM OLD.role THEN
      v_event_type := 'member_role_changed';
    ELSIF NEW.readiness IS DISTINCT FROM OLD.readiness THEN
      v_event_type := 'member_readiness_changed';
    ELSIF (
      NEW.display_name IS DISTINCT FROM OLD.display_name OR
      NEW.callsign IS DISTINCT FROM OLD.callsign OR
      NEW.vehicle_type IS DISTINCT FROM OLD.vehicle_type OR
      NEW.vehicle_label IS DISTINCT FROM OLD.vehicle_label OR
      NEW.avatar_color IS DISTINCT FROM OLD.avatar_color
    ) THEN
      v_event_type := 'room_updated';
    ELSE
      RETURN NEW;
    END IF;
  END IF;

  UPDATE public.rooms
  SET last_event_type = v_event_type
  WHERE id = v_room_id;

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_room_membership_change ON public.room_members;
CREATE TRIGGER trg_notify_room_membership_change
  AFTER INSERT OR UPDATE OR DELETE ON public.room_members
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_room_membership_change();

-- 5. Restrict execution permissions on internal trigger functions
REVOKE ALL ON FUNCTION public.prepare_room_sync_update FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notify_room_membership_change FROM PUBLIC, anon, authenticated;
