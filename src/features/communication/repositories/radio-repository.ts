import { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseBrowserClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { Database } from "@/lib/supabase";
import {
  FloorAcquireResult,
  RadioFloorState,
  RadioTokenPayload,
} from "../types";

type RadioFloorRow = Database["public"]["Tables"]["radio_floor_leases"]["Row"];

export class RadioConfigMissingError extends Error {
  public readonly code = "LIVEKIT_NOT_CONFIGURED";
  constructor(
    message = "LiveKit Crew Radio credentials are not configured on this server."
  ) {
    super(message);
    this.name = "RadioConfigMissingError";
  }
}

export class RadioAuthorizationError extends Error {
  public readonly code: string;
  constructor(message: string, code = "FORBIDDEN") {
    super(message);
    this.name = "RadioAuthorizationError";
    this.code = code;
  }
}

export function mapRadioFloorRowToState(row: RadioFloorRow): RadioFloorState {
  const now = Date.now();
  const expiresAtMs = row.expires_at ? Date.parse(row.expires_at) : null;
  const acquiredAtMs = row.acquired_at ? Date.parse(row.acquired_at) : null;
  const updatedAtMs = row.updated_at ? Date.parse(row.updated_at) : now;

  const isExpired =
    typeof expiresAtMs === "number" && Number.isFinite(expiresAtMs) && expiresAtMs <= now;

  const active = Boolean(row.is_transmitting) && !isExpired;

  return {
    roomId: row.room_id,
    isTransmitting: active,
    speakerMemberId: active ? row.speaker_member_id : null,
    speakerCallsign: active ? row.speaker_callsign : null,
    participantIdentity: active ? row.participant_identity : null,
    leaseId: active ? row.lease_id : null,
    acquiredAt: active && acquiredAtMs && Number.isFinite(acquiredAtMs) ? acquiredAtMs : null,
    expiresAt: active && expiresAtMs && Number.isFinite(expiresAtMs) ? expiresAtMs : null,
    updatedAt: Number.isFinite(updatedAtMs) ? updatedAtMs : now,
  };
}

export interface IRadioRepository {
  requestAccessToken(input: { roomId?: string; roomCode?: string }): Promise<RadioTokenPayload>;
  acquireFloor(roomId: string): Promise<FloorAcquireResult>;
  renewFloor(roomId: string, leaseId: string): Promise<{ renewed: boolean; expiresAt?: string | null }>;
  releaseFloor(roomId: string, leaseId?: string | null): Promise<void>;
  reconcileRoom(roomId: string): Promise<void>;
  getFloorState(roomId: string): Promise<RadioFloorState | null>;
  subscribeFloorChanges(
    roomId: string,
    onUpdate: (floor: RadioFloorState) => void,
    onReconcileRequired?: () => void
  ): () => void;
}

async function getBearerHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (!isSupabaseConfigured()) return headers;

  const supabase = getSupabaseBrowserClient();
  if (supabase) {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  }
  return headers;
}

export class ApiRadioRepository implements IRadioRepository {
  async requestAccessToken(input: {
    roomId?: string;
    roomCode?: string;
  }): Promise<RadioTokenPayload> {
    const headers = await getBearerHeaders();
    const response = await fetch("/api/radio/token", {
      method: "POST",
      headers,
      body: JSON.stringify(input),
    });

    const data = (await response.json().catch(() => ({}))) as {
      error?: string;
      code?: string;
    } & Partial<RadioTokenPayload>;

    if (!response.ok) {
      if (data.code === "LIVEKIT_NOT_CONFIGURED") {
        throw new RadioConfigMissingError(data.error);
      }
      if (response.status === 401 || response.status === 403 || response.status === 404) {
        throw new RadioAuthorizationError(
          data.error || "Not authorized to join Crew Radio.",
          data.code || "FORBIDDEN"
        );
      }
      throw new Error(data.error || "Failed to obtain Crew Radio token.");
    }

    if (!data.token || !data.wsUrl || !data.roomName || !data.roomId) {
      throw new Error("Incomplete Crew Radio token payload returned by server.");
    }

    return data as RadioTokenPayload;
  }

  async acquireFloor(roomId: string): Promise<FloorAcquireResult> {
    const headers = await getBearerHeaders();
    const response = await fetch("/api/radio/floor", {
      method: "POST",
      headers,
      body: JSON.stringify({ action: "acquire", roomId }),
    });

    const data = (await response.json().catch(() => ({}))) as FloorAcquireResult & {
      error?: string;
      code?: string;
    };

    if (response.status === 409) {
      return {
        acquired: false,
        reason: data.reason || "channel_busy",
        activeSpeaker: data.activeSpeaker ?? null,
      };
    }

    if (!response.ok) {
      if (data.code === "LIVEKIT_NOT_CONFIGURED") {
        throw new RadioConfigMissingError(data.error);
      }
      if (response.status === 401 || response.status === 403 || response.status === 404) {
        throw new RadioAuthorizationError(
          data.error || "Not authorized to speak on Crew Radio.",
          data.code || "FORBIDDEN"
        );
      }
      throw new Error(data.error || "Unable to acquire speaking channel.");
    }

    return data;
  }

  async renewFloor(
    roomId: string,
    leaseId: string
  ): Promise<{ renewed: boolean; expiresAt?: string | null }> {
    const headers = await getBearerHeaders();
    const response = await fetch("/api/radio/floor", {
      method: "POST",
      headers,
      body: JSON.stringify({ action: "renew", roomId, leaseId }),
    });

    const data = (await response.json().catch(() => ({}))) as {
      renewed?: boolean;
      expiresAt?: string | null;
      error?: string;
      code?: string;
    };

    if (response.status === 409) {
      return { renewed: false };
    }

    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        throw new RadioAuthorizationError(
          data.error || "Speaking authorization lost.",
          data.code || "FORBIDDEN"
        );
      }
      return { renewed: false };
    }

    return {
      renewed: Boolean(data.renewed),
      expiresAt: data.expiresAt ?? null,
    };
  }

  async releaseFloor(roomId: string, leaseId?: string | null): Promise<void> {
    const headers = await getBearerHeaders();
    const response = await fetch("/api/radio/floor", {
      method: "POST",
      keepalive: true,
      headers,
      body: JSON.stringify({
        action: "release",
        roomId,
        ...(leaseId ? { leaseId } : {}),
      }),
    });

    if (!response.ok && response.status !== 409) {
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      throw new Error(data.error || "Failed to release speaking channel.");
    }
  }

  async reconcileRoom(roomId: string): Promise<void> {
    const headers = await getBearerHeaders();
    await fetch("/api/radio/revoke", {
      method: "POST",
      keepalive: true,
      headers,
      body: JSON.stringify({
        action: "reconcile_room",
        roomId,
      }),
    }).catch(() => {});
  }

  async getFloorState(roomId: string): Promise<RadioFloorState | null> {
    if (!isSupabaseConfigured()) return null;
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return null;

    const { data, error } = await supabase
      .from("radio_floor_leases")
      .select("*")
      .eq("room_id", roomId)
      .maybeSingle();

    if (error || !data) {
      return null;
    }

    return mapRadioFloorRowToState(data as RadioFloorRow);
  }

  subscribeFloorChanges(
    roomId: string,
    onUpdate: (floor: RadioFloorState) => void,
    onReconcileRequired?: () => void
  ): () => void {
    if (!isSupabaseConfigured() || typeof window === "undefined") {
      return () => {};
    }

    const supabase: SupabaseClient<Database> | null = getSupabaseBrowserClient();
    if (!supabase) {
      return () => {};
    }

    const channel: RealtimeChannel = supabase
      .channel(`realtime:vayro_radio_floor:${roomId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "radio_floor_leases",
          filter: `room_id=eq.${roomId}`,
        },
        (payload) => {
          const row = payload.new as RadioFloorRow | null | undefined;
          if (row && row.room_id === roomId) {
            onUpdate(mapRadioFloorRowToState(row));
          }
        }
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "radio_floor_leases",
          filter: `room_id=eq.${roomId}`,
        },
        (payload) => {
          const row = payload.new as RadioFloorRow | null | undefined;
          if (row && row.room_id === roomId) {
            onUpdate(mapRadioFloorRowToState(row));
          }
        }
      );

    channel.subscribe((status) => {
      if (status === "SUBSCRIBED") {
        onReconcileRequired?.();
      }
    });

    return () => {
      void supabase.removeChannel(channel).catch(() => {});
    };
  }
}

export const radioRepository = new ApiRadioRepository();
