import { AccessToken, RoomServiceClient, TrackSource } from "livekit-server-sdk";
import { env } from "@/constants/env";

export class LiveKitConfigurationError extends Error {
  public readonly code = "LIVEKIT_NOT_CONFIGURED";
  constructor(
    message = "LiveKit Crew Radio credentials (LIVEKIT_URL / NEXT_PUBLIC_LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET) are not configured on the server."
  ) {
    super(message);
    this.name = "LiveKitConfigurationError";
  }
}

export interface LiveKitServerConfig {
  wsUrl: string;
  httpUrl: string;
  apiKey: string;
  apiSecret: string;
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function assertValidUuid(value: string, label = "ID"): string {
  const trimmed = value.trim();
  if (!UUID_REGEX.test(trimmed)) {
    throw new Error(`Invalid ${label} format.`);
  }
  return trimmed.toLowerCase();
}

export function normalizeLiveKitUrls(rawUrl: string): { wsUrl: string; httpUrl: string } {
  const trimmed = rawUrl.trim().replace(/\/+$/, "");
  const parsed = new URL(trimmed);

  if (parsed.protocol === "https:") {
    return {
      wsUrl: `wss://${parsed.host}${parsed.pathname}`.replace(/\/+$/, ""),
      httpUrl: `https://${parsed.host}${parsed.pathname}`.replace(/\/+$/, ""),
    };
  }
  if (parsed.protocol === "http:") {
    return {
      wsUrl: `ws://${parsed.host}${parsed.pathname}`.replace(/\/+$/, ""),
      httpUrl: `http://${parsed.host}${parsed.pathname}`.replace(/\/+$/, ""),
    };
  }
  if (parsed.protocol === "wss:") {
    return {
      wsUrl: trimmed,
      httpUrl: `https://${parsed.host}${parsed.pathname}`.replace(/\/+$/, ""),
    };
  }
  if (parsed.protocol === "ws:") {
    return {
      wsUrl: trimmed,
      httpUrl: `http://${parsed.host}${parsed.pathname}`.replace(/\/+$/, ""),
    };
  }

  throw new LiveKitConfigurationError("Invalid LiveKit URL scheme. Expected wss:// or https://.");
}

export function getLiveKitServerConfig(): LiveKitServerConfig {
  const rawUrl = env.livekit.url.trim();
  const apiKey = env.livekit.apiKey.trim();
  const apiSecret = env.livekit.apiSecret.trim();

  if (!rawUrl || !apiKey || !apiSecret) {
    throw new LiveKitConfigurationError();
  }

  let urls: { wsUrl: string; httpUrl: string };
  try {
    urls = normalizeLiveKitUrls(rawUrl);
  } catch (err) {
    if (err instanceof LiveKitConfigurationError) throw err;
    throw new LiveKitConfigurationError("LIVEKIT_URL is not a valid URL.");
  }

  return {
    wsUrl: urls.wsUrl,
    httpUrl: urls.httpUrl,
    apiKey,
    apiSecret,
  };
}

/**
 * Derives an opaque, non-guessable LiveKit room name strictly from the
 * verified PostgreSQL room UUID.
 */
export function deriveLiveKitRoomName(roomId: string): string {
  return `vayro-convoy-${assertValidUuid(roomId, "roomId")}`;
}

/**
 * Derives a room-scoped participant identity strictly from verified room UUID
 * and authenticated Supabase `auth.uid()`.
 */
export function deriveLiveKitIdentity(roomId: string, userId: string): string {
  return `${assertValidUuid(roomId, "roomId")}:${assertValidUuid(userId, "userId")}`;
}

export interface MintRadioTokenInput {
  roomId: string;
  userId: string;
  displayName: string;
  memberId: string;
  role: string;
  vehicleType: string;
  callsign: string;
  ttlSeconds?: number;
}

/**
 * Mints a short-lived LiveKit token with microphone publishing DISABLED by
 * default. Publishing permission is granted dynamically by the trusted backend
 * only while the caller holds the database speaking-floor lease.
 */
export async function mintConvoyRadioToken(input: MintRadioTokenInput): Promise<{
  token: string;
  wsUrl: string;
  roomName: string;
  participantIdentity: string;
  expiresAt: number;
}> {
  const config = getLiveKitServerConfig();
  const roomName = deriveLiveKitRoomName(input.roomId);
  const participantIdentity = deriveLiveKitIdentity(input.roomId, input.userId);
  const ttlSeconds = Math.min(Math.max(input.ttlSeconds ?? 300, 60), 600);
  const expiresAt = Date.now() + ttlSeconds * 1000;

  const token = new AccessToken(config.apiKey, config.apiSecret, {
    identity: participantIdentity,
    name: input.displayName,
    ttl: ttlSeconds,
    metadata: JSON.stringify({
      memberId: input.memberId,
      role: input.role,
      vehicleType: input.vehicleType,
      callsign: input.callsign,
    }),
  });

  token.addGrant({
    roomJoin: true,
    room: roomName,
    canSubscribe: true,
    canPublish: false,
    canPublishSources: [],
    canPublishData: false,
    canUpdateOwnMetadata: false,
  });

  return {
    token: await token.toJwt(),
    wsUrl: config.wsUrl,
    roomName,
    participantIdentity,
    expiresAt,
  };
}

export function createLiveKitRoomService(config: LiveKitServerConfig): RoomServiceClient {
  return new RoomServiceClient(config.httpUrl, config.apiKey, config.apiSecret);
}

function isNotFoundLiveKitError(err: unknown): boolean {
  const errObj = err as { status?: unknown; code?: unknown; message?: unknown } | null;
  if (errObj?.status === 404 || errObj?.code === "not_found") {
    return true;
  }
  const msg = err instanceof Error ? err.message.toLowerCase() : "";
  return (
    msg.includes("not found") ||
    msg.includes("not_found") ||
    msg.includes("404") ||
    msg.includes("does not exist") ||
    msg.includes("no such participant") ||
    msg.includes("no such room")
  );
}

/**
 * Grants or revokes microphone-only publishing permissions on the LiveKit SFU.
 * When revoking (`canPublish = false`), also mutes any active audio tracks so
 * stale speakers cannot keep transmitting after losing the floor lease.
 */
export async function setLiveKitSpeakerPermission(
  roomName: string,
  participantIdentity: string,
  canPublish: boolean,
  options?: { ignoreMissingParticipant?: boolean }
): Promise<void> {
  const config = getLiveKitServerConfig();
  const roomService = createLiveKitRoomService(config);

  try {
    await roomService.updateParticipant(roomName, participantIdentity, {
      permission: {
        canSubscribe: true,
        canPublish,
        canPublishSources: canPublish ? [TrackSource.MICROPHONE] : [],
        canPublishData: false,
        canUpdateMetadata: false,
      },
    });

    if (!canPublish) {
      try {
        const info = await roomService.getParticipant(roomName, participantIdentity);
        for (const track of info.tracks) {
          if (track.sid && !track.muted && track.source === TrackSource.MICROPHONE) {
            await roomService
              .mutePublishedTrack(roomName, participantIdentity, track.sid, true)
              .catch(() => {});
          }
        }
      } catch {
        // Participant may have already unpublished or disconnected
      }
    }
  } catch (err) {
    if (options?.ignoreMissingParticipant && isNotFoundLiveKitError(err)) {
      return;
    }
    throw err;
  }
}

/**
 * Revokes microphone publish permissions on LiveKit, or forcibly disconnects
 * the participant if permission update fails (guaranteeing no active speaker
 * remains stuck with `canPublish: true` on transient SFU errors).
 */
export async function revokeOrDisconnectLiveKitSpeaker(
  roomName: string,
  participantIdentity: string,
  options?: { ignoreMissingParticipant?: boolean }
): Promise<{ revoked: boolean; disconnectedFallback: boolean }> {
  try {
    await setLiveKitSpeakerPermission(roomName, participantIdentity, false, options);
    return { revoked: true, disconnectedFallback: false };
  } catch {
    // Retry permission revocation once before escalating to forced participant disconnect
    try {
      await setLiveKitSpeakerPermission(roomName, participantIdentity, false, options);
      return { revoked: true, disconnectedFallback: false };
    } catch {
      await disconnectLiveKitParticipant(roomName, participantIdentity);
      return { revoked: true, disconnectedFallback: true };
    }
  }
}

export async function disconnectLiveKitParticipant(
  roomName: string,
  participantIdentity: string
): Promise<void> {
  const config = getLiveKitServerConfig();
  const roomService = createLiveKitRoomService(config);

  // Best-effort immediate mute + permission lock before disconnect
  await setLiveKitSpeakerPermission(roomName, participantIdentity, false, {
    ignoreMissingParticipant: true,
  }).catch(() => {});

  const revokeTokenTs = BigInt(Math.floor(Date.now() / 1000) + 1);
  try {
    await roomService.removeParticipant(roomName, participantIdentity, {
      revokeTokenTs,
    });
  } catch (err) {
    if (!isNotFoundLiveKitError(err)) {
      throw err;
    }
  }
}

export async function listLiveKitParticipantIdentities(roomName: string): Promise<string[]> {
  const config = getLiveKitServerConfig();
  const roomService = createLiveKitRoomService(config);
  try {
    const participants = await roomService.listParticipants(roomName);
    return participants.map((p) => p.identity).filter(Boolean);
  } catch (err) {
    if (isNotFoundLiveKitError(err)) {
      return [];
    }
    throw err;
  }
}

export async function reconcileLiveKitParticipants(
  roomName: string,
  allowedIdentities: string[]
): Promise<{ evictedIdentities: string[] }> {
  const allowedSet = new Set(allowedIdentities);
  const currentIdentities = await listLiveKitParticipantIdentities(roomName);
  const unauthorized = currentIdentities.filter((id) => !allowedSet.has(id));

  const evictedIdentities: string[] = [];
  for (const identity of unauthorized) {
    await disconnectLiveKitParticipant(roomName, identity);
    evictedIdentities.push(identity);
  }

  return { evictedIdentities };
}

export async function closeLiveKitRoom(roomName: string): Promise<void> {
  const config = getLiveKitServerConfig();
  const roomService = createLiveKitRoomService(config);
  try {
    await roomService.deleteRoom(roomName);
  } catch (err) {
    if (!isNotFoundLiveKitError(err)) {
      throw err;
    }
  }
}
