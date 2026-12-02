-- ==============================================================================
-- VAYRO Migration: Phase 06 — Realtime Room & Member Synchronization
-- ==============================================================================
--
-- Realtime Security Architecture:
-- 1. Tables remain strictly read-only for clients via PostgREST (INSERT, UPDATE, DELETE revoked).
-- 2. Supabase Realtime listens to PostgreSQL's replication stream (wal2json).
-- 3. When atomic stored procedures commit changes, PostgreSQL emits WAL records.
-- 4. Supabase Realtime validates the subscriber's JWT against the existing SELECT RLS policies:
--    - "Members can view their room" on public.rooms
--    - "Members can view other members in their room" on public.room_members
--    Only authorized members of the convoy room receive realtime event payloads.
-- 5. REPLICA IDENTITY FULL guarantees that OLD row values (room_id, role, is_host)
--    are fully included in UPDATE and DELETE events, allowing proper filter matching.
-- ==============================================================================

-- 1. Set REPLICA IDENTITY FULL for full payload on UPDATE and DELETE
ALTER TABLE public.rooms REPLICA IDENTITY FULL;
ALTER TABLE public.room_members REPLICA IDENTITY FULL;

-- 2. Add tables to supabase_realtime publication idempotently
DO $$
BEGIN
  -- Check if supabase_realtime publication exists (standard in Supabase)
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    -- Add rooms table if not already added
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables 
      WHERE pubname = 'supabase_realtime' 
        AND schemaname = 'public' 
        AND tablename = 'rooms'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.rooms;
    END IF;

    -- Add room_members table if not already added
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables 
      WHERE pubname = 'supabase_realtime' 
        AND schemaname = 'public' 
        AND tablename = 'room_members'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.room_members;
    END IF;
  END IF;
END $$;
