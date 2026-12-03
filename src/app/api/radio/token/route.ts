import { NextResponse } from "next/server";
import { authenticateRouteRequest } from "@/lib/supabase/route-auth";
import { SupabaseConfigurationError } from "@/lib/supabase/client";
import {
  assertValidUuid,
  LiveKitConfigurationError,
  mintConvoyRadioToken,
} from "@/lib/livekit/server";
import { normalizeRoomCode, isValidRoomCode } from "@/features/rooms/utils/room-code";

export async function POST(request: Request) {
  try {
    const auth = await authenticateRouteRequest();
    if (!auth) {
      return NextResponse.json(
        { error: "Authentication required to access Crew Radio.", code: "UNAUTHORIZED" },
        { status: 401 }
      );
    }

    let body: { roomId?: unknown; roomCode?: unknown };
    try {
      body = (await request.json()) as { roomId?: unknown; roomCode?: unknown };
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON request body.", code: "BAD_REQUEST" },
        { status: 400 }
      );
    }

    let validatedRoomId: string | null = null;
    let validatedRoomCode: string | null = null;

    if (typeof body.roomId === "string" && body.roomId.trim().length > 0) {
      try {
        validatedRoomId = assertValidUuid(body.roomId, "roomId");
      } catch {
        return NextResponse.json(
          { error: "Invalid roomId format.", code: "BAD_REQUEST" },
          { status: 400 }
        );
      }
    } else if (typeof body.roomCode === "string" && body.roomCode.trim().length > 0) {
      const normalized = normalizeRoomCode(body.roomCode);
      if (!isValidRoomCode(normalized)) {
        return NextResponse.json(
          { error: "Invalid convoy room code format.", code: "BAD_REQUEST" },
          { status: 400 }
        );
      }
      validatedRoomCode = normalized;
    } else {
      return NextResponse.json(
        { error: "Either roomId or roomCode is required.", code: "BAD_REQUEST" },
        { status: 400 }
      );
    }

    // Verify active room membership, non-closed status, and non-kicked status in PostgreSQL
    const { data: access, error: rpcError } = await auth.supabase.rpc(
      "verify_convoy_radio_access",
      {
        p_room_id: validatedRoomId,
        p_room_code: validatedRoomCode,
      }
    );

    if (rpcError || !access) {
      const msg = rpcError?.message || "Radio access denied.";
      if (msg.includes("RoomNotFoundError")) {
        return NextResponse.json(
          { error: "Convoy room not found.", code: "ROOM_NOT_FOUND" },
          { status: 404 }
        );
      }
      if (msg.includes("RoomClosedError")) {
        return NextResponse.json(
          { error: "This convoy room has concluded or been closed.", code: "ROOM_CLOSED" },
          { status: 403 }
        );
      }
      if (msg.includes("MemberRemovedError")) {
        return NextResponse.json(
          { error: "You were removed from this convoy by the host.", code: "MEMBER_REMOVED" },
          { status: 403 }
        );
      }
      return NextResponse.json(
        { error: msg, code: "FORBIDDEN" },
        { status: 403 }
      );
    }

    // Double-check verified user matches authenticated session
    if (access.user_id !== auth.user.id) {
      return NextResponse.json(
        { error: "Authenticated user identity mismatch.", code: "FORBIDDEN" },
        { status: 403 }
      );
    }

    const minted = await mintConvoyRadioToken({
      roomId: access.room_id,
      userId: auth.user.id,
      displayName: access.display_name,
      memberId: access.member_id,
      role: access.role,
      vehicleType: access.vehicle_type,
      callsign: access.callsign,
    });

    return NextResponse.json({
      token: minted.token,
      wsUrl: minted.wsUrl,
      roomName: minted.roomName,
      roomId: access.room_id,
      roomCode: access.room_code,
      memberId: access.member_id,
      participantIdentity: minted.participantIdentity,
      expiresAt: minted.expiresAt,
    });
  } catch (err) {
    if (err instanceof LiveKitConfigurationError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: 503 }
      );
    }
    if (err instanceof SupabaseConfigurationError) {
      return NextResponse.json(
        { error: err.message, code: "SUPABASE_NOT_CONFIGURED" },
        { status: 503 }
      );
    }
    const message = err instanceof Error ? err.message : "Failed to issue Crew Radio token.";
    return NextResponse.json({ error: message, code: "INTERNAL_ERROR" }, { status: 500 });
  }
}
