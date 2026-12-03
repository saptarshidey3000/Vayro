export type RadioConnectionStatus =
  | "DISCONNECTED"
  | "CONNECTING"
  | "CONNECTED"
  | "RECONNECTING"
  | "NOT_CONFIGURED"
  | "ERROR";

export type PttSpeakerState =
  | "IDLE"
  | "REQUESTING"
  | "TRANSMITTING"
  | "RELEASING"
  | "BUSY"
  | "ERROR";

export type MicPermissionState =
  | "UNKNOWN"
  | "PROMPT_REQUIRED"
  | "GRANTED"
  | "DENIED"
  | "UNAVAILABLE"
  | "IN_USE";

export interface RadioTokenPayload {
  token: string;
  wsUrl: string;
  roomName: string;
  roomId: string;
  roomCode: string;
  memberId: string;
  participantIdentity: string;
  expiresAt: number;
}

export interface RadioFloorState {
  roomId: string;
  isTransmitting: boolean;
  speakerMemberId: string | null;
  speakerCallsign: string | null;
  participantIdentity: string | null;
  leaseId: string | null;
  acquiredAt: number | null;
  expiresAt: number | null;
  updatedAt: number;
}

export interface FloorAcquireResult {
  acquired: boolean;
  reason?: string;
  leaseId?: string;
  participantIdentity?: string;
  expiresAt?: string;
  activeSpeaker?: {
    memberId: string | null;
    callsign: string | null;
    participantIdentity: string | null;
    expiresAt: string | null;
  } | null;
}

export interface RadioParticipantStatus {
  memberId: string;
  displayName: string;
  role: string;
  vehicleType: string;
  avatarColor?: string;
  isConnectedToRadio: boolean;
  isSpeaking: boolean;
  canPublish: boolean;
  isSelf: boolean;
}
