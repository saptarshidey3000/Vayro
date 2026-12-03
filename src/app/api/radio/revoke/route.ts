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
  reconcileLiveKitParticipants,
} from "@/lib/livekit/server";

/**
 * Trusted server-side LiveKit revocation & reconciliation endpoint:
 * - `kick_member`: verifies host + target removal in PostgreSQL, then disconnects
 *   the target participant and revokes prior tokens.
 * - `close_room`: verifies host + closed room status in PostgreSQL, then deletes
 *   the LiveKit room so all participants disconnect immediately.
 * - `leave_self`: verifies caller is no longer an active member, disconnects their
 *   own LiveKit participant, and deletes the LiveKit room if the last member closed it.
 * - `reconcile_room`: verifies caller is an active member (or room is closed) and
 *   evicts any stale LiveKit participants whose identities are no longer in PostgreSQL
 *   (covers direct DB RPCs, missed client calls, or tab closures).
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

    const livekitRoomName = deriveLiveKitRoomName(roomId);

    if (body.action === "close_room") {
      const { error: rpcError } = await auth.supabase.rpc("verify_radio_host_revoke", {
        p_room_id: roomId,
        p_target_user_id: null,
      });

      if (rpcError) {
        const msg = rpcError.message;
        const status = msg.includes("RoomStillActiveError") ? 409 : 403;
        return NextResponse.json({ error: msg, code: "FORBIDDEN" }, { status });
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

      const { error: rpcError } = await auth.supabase.rpc("verify_radio_host_revoke", {
        p_room_id: roomId,
        p_target_user_id: targetUserId,
      });

      if (rpcError) {
        const msg = rpcError.message;
        const status = msg.includes("TargetStillMemberError") ? 409 : 403;
        return NextResponse.json({ error: msg, code: "FORBIDDEN" }, { status });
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

    if (body.action === "leave_self") {
      const { data: leaveCheck, error: rpcError } = await auth.supabase.rpc(
        "verify_radio_self_leave_revocation",
        { p_room_id: roomId }
      );

      if (rpcError || !leaveCheck) {
        const msg = rpcError?.message || "Self revocation unauthorized.";
        const status = msg.includes("StillMemberError") ? 409 : 403;
        return NextResponse.json({ error: msg, code: "FORBIDDEN" }, { status });
      }

      const selfIdentity =
        leaveCheck.participant_identity || deriveLiveKitIdentity(roomId, auth.user.id);

      try {
        await disconnectLiveKitParticipant(livekitRoomName, selfIdentity);
        if (leaveCheck.room_status === "closed") {
          await closeLiveKitRoom(livekitRoomName);
        }
      } catch (err) {
        if (err instanceof LiveKitConfigurationError) {
          return NextResponse.json({ revoked: false, skipped: "livekit_not_configured" });
        }
        throw err;
      }

      return NextResponse.json({
        revoked: true,
        scope: leaveCheck.room_status === "closed" ? "room" : "self",
      });
    }

    if (body.action === "reconcile_room") {
      const { data: roster, error: rpcError } = await auth.supabase.rpc(
        "get_active_radio_roster",
        { p_room_id: roomId }
      );

      if (rpcError || !roster) {
        return NextResponse.json(
          { error: rpcError?.message || "Unauthorized roster reconciliation.", code: "FORBIDDEN" },
          { status: 403 }
        );
      }

      try {
        if (roster.room_status === "closed") {
          await closeLiveKitRoom(livekitRoomName);
          return NextResponse.json({
            revoked: true,
            scope: "room_closed",
            evictedIdentities: [],
          });
        }

        const allowedIdentities = Array.isArray(roster.active_identities)
          ? roster.active_identities
          : [];
        const { evictedIdentities } = await reconcileLiveKitParticipants(
          livekitRoomName,
          allowedIdentities
        );

        return NextResponse.json({
          revoked: evictedIdentities.length > 0,
          scope: "reconcile",
          evictedIdentities,
        });
      } catch (err) {
        if (err instanceof LiveKitConfigurationError) {
          return NextResponse.json({ revoked: false, skipped: "livekit_not_configured" });
        }
        throw err;
      }
    }

    return NextResponse.json(
      { error: "Unsupported revocation action.", code: "BAD_REQUEST" },
      { status: 400 }
    );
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
