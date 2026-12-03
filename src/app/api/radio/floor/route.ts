import { NextResponse } from "next/server";
import { authenticateRouteRequest } from "@/lib/supabase/route-auth";
import { SupabaseConfigurationError } from "@/lib/supabase/client";
import {
  assertValidUuid,
  closeLiveKitRoom,
  deriveLiveKitIdentity,
  deriveLiveKitRoomName,
  disconnectLiveKitParticipant,
  getLiveKitServerConfig,
  LiveKitConfigurationError,
  revokeOrDisconnectLiveKitSpeaker,
  setLiveKitSpeakerPermission,
} from "@/lib/livekit/server";

type FloorAction = "acquire" | "renew" | "release";

export async function POST(request: Request) {
  try {
    const auth = await authenticateRouteRequest();
    if (!auth) {
      return NextResponse.json(
        { error: "Authentication required for speaking floor actions.", code: "UNAUTHORIZED" },
        { status: 401 }
      );
    }

    // Validate LiveKit server configuration upfront before mutating floor state
    getLiveKitServerConfig();

    let body: { action?: unknown; roomId?: unknown; leaseId?: unknown };
    try {
      body = (await request.json()) as { action?: unknown; roomId?: unknown; leaseId?: unknown };
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON request body.", code: "BAD_REQUEST" },
        { status: 400 }
      );
    }

    const action = body.action as FloorAction;
    if (action !== "acquire" && action !== "renew" && action !== "release") {
      return NextResponse.json(
        { error: "Invalid action. Expected acquire, renew, or release.", code: "BAD_REQUEST" },
        { status: 400 }
      );
    }

    if (typeof body.roomId !== "string") {
      return NextResponse.json(
        { error: "roomId is required.", code: "BAD_REQUEST" },
        { status: 400 }
      );
    }

    let roomId: string;
    try {
      roomId = assertValidUuid(body.roomId, "roomId");
    } catch {
      return NextResponse.json(
        { error: "Invalid roomId format.", code: "BAD_REQUEST" },
        { status: 400 }
      );
    }

    let leaseId: string | null = null;
    if (typeof body.leaseId === "string" && body.leaseId.trim().length > 0) {
      try {
        leaseId = assertValidUuid(body.leaseId, "leaseId");
      } catch {
        return NextResponse.json(
          { error: "Invalid leaseId format.", code: "BAD_REQUEST" },
          { status: 400 }
        );
      }
    }

    const livekitRoomName = deriveLiveKitRoomName(roomId);
    const participantIdentity = deriveLiveKitIdentity(roomId, auth.user.id);

    if (action === "acquire") {
      const { data: result, error: rpcError } = await auth.supabase.rpc(
        "acquire_radio_floor_atomic",
        {
          p_room_id: roomId,
          p_ttl_seconds: 30,
        }
      );

      if (rpcError || !result) {
        const msg = rpcError?.message || "Failed to acquire speaking floor.";
        if (msg.includes("RoomNotFoundError")) {
          return NextResponse.json({ error: msg, code: "ROOM_NOT_FOUND" }, { status: 404 });
        }
        if (
          msg.includes("RoomClosedError") ||
          msg.includes("MemberRemovedError") ||
          msg.includes("UnauthorizedRadioActionError")
        ) {
          return NextResponse.json({ error: msg, code: "FORBIDDEN" }, { status: 403 });
        }
        return NextResponse.json({ error: msg, code: "RPC_ERROR" }, { status: 500 });
      }

      if (!result.acquired) {
        return NextResponse.json(
          {
            acquired: false,
            reason: result.reason || "channel_busy",
            activeSpeaker: result.lease
              ? {
                  memberId: result.lease.speaker_member_id,
                  callsign: result.lease.speaker_callsign,
                  participantIdentity: result.lease.participant_identity,
                  expiresAt: result.lease.expires_at,
                }
              : null,
          },
          { status: 409 }
        );
      }

      const grantedLeaseId = result.lease_id!;
      const evictedIdentity = result.evicted_participant_identity;

      try {
        // 1. Revoke any expired prior owner's LiveKit publishing permission BEFORE enabling new speaker
        // Escalates to forced disconnect if LiveKit permission update fails.
        if (evictedIdentity && evictedIdentity !== participantIdentity) {
          await revokeOrDisconnectLiveKitSpeaker(livekitRoomName, evictedIdentity, {
            ignoreMissingParticipant: true,
          });
        }

        // 2. Grant microphone-only publish permission on LiveKit to the authorized owner
        await setLiveKitSpeakerPermission(livekitRoomName, participantIdentity, true);
      } catch (lkErr) {
        // Roll back DB lease cleanly if LiveKit could not authorize the participant
        await auth.supabase
          .rpc("release_radio_floor_atomic", {
            p_room_id: roomId,
            p_lease_id: grantedLeaseId,
          })
          .then(
            () => {},
            () => {}
          );

        const msg =
          lkErr instanceof Error
            ? lkErr.message
            : "Radio server could not authorize microphone publishing.";
        return NextResponse.json(
          {
            acquired: false,
            error: msg,
            code: "LIVEKIT_PERMISSION_FAILED",
          },
          { status: 502 }
        );
      }

      return NextResponse.json({
        acquired: true,
        leaseId: grantedLeaseId,
        participantIdentity,
        expiresAt: result.lease.expires_at,
        speakerCallsign: result.lease.speaker_callsign,
        speakerMemberId: result.lease.speaker_member_id,
      });
    }

    if (action === "renew") {
      if (!leaseId) {
        return NextResponse.json(
          { error: "leaseId is required to renew speaking floor.", code: "BAD_REQUEST" },
          { status: 400 }
        );
      }

      const { data: result, error: rpcError } = await auth.supabase.rpc(
        "renew_radio_floor_atomic",
        {
          p_room_id: roomId,
          p_lease_id: leaseId,
          p_ttl_seconds: 30,
        }
      );

      if (rpcError || !result) {
        const msg = rpcError?.message || "Failed to renew lease.";
        if (msg.includes("RoomClosedError")) {
          await closeLiveKitRoom(livekitRoomName).catch(() => {});
        } else if (
          msg.includes("UnauthorizedRadioActionError") ||
          msg.includes("MemberRemovedError")
        ) {
          await disconnectLiveKitParticipant(livekitRoomName, participantIdentity).catch(() => {});
        } else {
          await revokeOrDisconnectLiveKitSpeaker(livekitRoomName, participantIdentity, {
            ignoreMissingParticipant: true,
          }).catch(() => {});
        }
        return NextResponse.json(
          { renewed: false, error: msg, code: "FORBIDDEN" },
          { status: 403 }
        );
      }

      if (!result.renewed) {
        await revokeOrDisconnectLiveKitSpeaker(livekitRoomName, participantIdentity, {
          ignoreMissingParticipant: true,
        }).catch(() => {});
        return NextResponse.json(
          { renewed: false, reason: result.reason || "lease_lost" },
          { status: 409 }
        );
      }

      return NextResponse.json({
        renewed: true,
        leaseId,
        expiresAt: result.lease?.expires_at || null,
      });
    }

    // Action: release
    const { data: releaseRes, error: releaseError } = await auth.supabase.rpc(
      "release_radio_floor_atomic",
      {
        p_room_id: roomId,
        p_lease_id: leaseId,
      }
    );

    if (releaseError) {
      const msg = releaseError.message;
      // Only revoke the caller's own LiveKit publish permission; never disturb an active peer's floor
      await setLiveKitSpeakerPermission(livekitRoomName, participantIdentity, false, {
        ignoreMissingParticipant: true,
      }).catch(() => {});
      if (msg.includes("UnauthorizedRadioActionError")) {
        return NextResponse.json({ error: msg, code: "FORBIDDEN" }, { status: 403 });
      }
      return NextResponse.json({ error: msg, code: "RPC_ERROR" }, { status: 500 });
    }

    let livekitRevoked = true;
    if (releaseRes?.released) {
      const identityToRevoke = releaseRes.participant_identity || participantIdentity;
      try {
        await revokeOrDisconnectLiveKitSpeaker(livekitRoomName, identityToRevoke, {
          ignoreMissingParticipant: true,
        });
      } catch {
        livekitRevoked = false;
      }
    }

    return NextResponse.json({
      released: Boolean(releaseRes?.released),
      livekitRevoked,
      reason: releaseRes?.reason || null,
    });
  } catch (err) {
    if (err instanceof LiveKitConfigurationError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: 503 });
    }
    if (err instanceof SupabaseConfigurationError) {
      return NextResponse.json(
        { error: err.message, code: "SUPABASE_NOT_CONFIGURED" },
        { status: 503 }
      );
    }
    const message = err instanceof Error ? err.message : "Floor control request failed.";
    return NextResponse.json({ error: message, code: "INTERNAL_ERROR" }, { status: 500 });
  }
}
