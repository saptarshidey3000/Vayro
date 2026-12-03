import { NextResponse } from "next/server";
import { authenticateRouteRequest } from "@/lib/supabase/route-auth";
import { SupabaseConfigurationError } from "@/lib/supabase/client";
import {
  assertValidUuid,
  closeLiveKitRoom,
  deriveLiveKitIdentity,
  deriveLiveKitRoomName,
  disconnectLiveKitParticipant,
  LiveKitConfigurationError,
} from "@/lib/livekit/server";

/**
 * Trusted host-triggered LiveKit revocation endpoint:
 * - `kick_member`: verifies caller is room host and target is no longer an active
 *   member of `room_members`, then disconnects the target from LiveKit.
 * - `close_room`: verifies caller is room host and room is `closed`, then deletes
 *   the LiveKit room so all participants disconnect immediately.
 */
export async function POST(request: Request) {
  try {
    const auth = await authenticateRouteRequest();
    if (!auth) {
      return NextResponse.json(
        { error: "Authentication required.", code: "UNAUTHORIZED" },
        { status: 401 }
      );
    }

    let body: { action?: unknown; roomId?: unknown; targetUserId?: unknown };
    try {
      body = (await request.json()) as {
        action?: unknown;
        roomId?: unknown;
        targetUserId?: unknown;
      };
    } catch {
      return NextResponse.json({ error: "Invalid JSON body.", code: "BAD_REQUEST" }, { status: 400 });
    }

    if (typeof body.roomId !== "string") {
      return NextResponse.json({ error: "roomId is required.", code: "BAD_REQUEST" }, { status: 400 });
    }

    let roomId: string;
    try {
      roomId = assertValidUuid(body.roomId, "roomId");
    } catch {
      return NextResponse.json({ error: "Invalid roomId format.", code: "BAD_REQUEST" }, { status: 400 });
    }

    const { data: room, error: roomError } = await auth.supabase
      .from("rooms")
      .select("id, status, host_user_id")
      .eq("id", roomId)
      .maybeSingle();

    if (roomError || !room) {
      return NextResponse.json({ error: "Room not found or unauthorized.", code: "FORBIDDEN" }, { status: 403 });
    }

    if (room.host_user_id !== auth.user.id) {
      return NextResponse.json(
        { error: "Only the convoy host may revoke LiveKit access.", code: "FORBIDDEN" },
        { status: 403 }
      );
    }

    const livekitRoomName = deriveLiveKitRoomName(roomId);

    if (body.action === "close_room") {
      if (room.status !== "closed") {
        return NextResponse.json(
          { error: "Room must be closed before closing Crew Radio.", code: "CONFLICT" },
          { status: 409 }
        );
      }

      try {
        await closeLiveKitRoom(livekitRoomName);
      } catch (err) {
        if (err instanceof LiveKitConfigurationError) {
          return NextResponse.json({ revoked: false, skipped: "livekit_not_configured" });
        }
        throw err;
      }

      return NextResponse.json({ revoked: true, scope: "room" });
    }

    if (body.action === "kick_member") {
      if (typeof body.targetUserId !== "string") {
        return NextResponse.json(
          { error: "targetUserId is required.", code: "BAD_REQUEST" },
          { status: 400 }
        );
      }

      let targetUserId: string;
      try {
        targetUserId = assertValidUuid(body.targetUserId, "targetUserId");
      } catch {
        return NextResponse.json(
          { error: "Invalid targetUserId format.", code: "BAD_REQUEST" },
          { status: 400 }
        );
      }

      // Confirm target user is no longer an active member before disconnecting
      const { data: stillMember } = await auth.supabase
        .from("room_members")
        .select("id")
        .eq("room_id", roomId)
        .eq("user_id", targetUserId)
        .maybeSingle();

      if (stillMember) {
        return NextResponse.json(
          { error: "Target user is still an active room member.", code: "CONFLICT" },
          { status: 409 }
        );
      }

      const targetIdentity = deriveLiveKitIdentity(roomId, targetUserId);

      try {
        await disconnectLiveKitParticipant(livekitRoomName, targetIdentity);
      } catch (err) {
        if (err instanceof LiveKitConfigurationError) {
          return NextResponse.json({ revoked: false, skipped: "livekit_not_configured" });
        }
        throw err;
      }

      return NextResponse.json({ revoked: true, scope: "participant" });
    }

    return NextResponse.json({ error: "Unsupported revocation action.", code: "BAD_REQUEST" }, { status: 400 });
  } catch (err) {
    if (err instanceof SupabaseConfigurationError) {
      return NextResponse.json(
        { error: err.message, code: "SUPABASE_NOT_CONFIGURED" },
        { status: 503 }
      );
    }
    const message = err instanceof Error ? err.message : "Failed to revoke LiveKit access.";
    return NextResponse.json({ error: message, code: "INTERNAL_ERROR" }, { status: 500 });
  }
}
