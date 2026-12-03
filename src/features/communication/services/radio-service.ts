import { radioRepository } from "../repositories/radio-repository";
import { FloorAcquireResult, RadioFloorState } from "../types";

/**
 * Plays a short, restrained walkie-talkie chirp via Web Audio API when PTT
 * engages or releases. Strictly non-blocking and optional.
 */
export function playWalkieChirp(kind: "tx_start" | "tx_end" | "busy"): void {
  if (typeof window === "undefined") return;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;

  try {
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    const now = ctx.currentTime;
    if (kind === "tx_start") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(980, now);
      osc.frequency.exponentialRampToValueAtTime(1320, now + 0.06);
    } else if (kind === "tx_end") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(760, now);
      osc.frequency.exponentialRampToValueAtTime(540, now + 0.06);
    } else {
      osc.type = "triangle";
      osc.frequency.setValueAtTime(340, now);
    }

    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.085);

    setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 150);
  } catch {
    // Ignore autoplay/WebAudio restrictions cleanly
  }
}

export class RadioService {
  acquireFloor(roomId: string): Promise<FloorAcquireResult> {
    return radioRepository.acquireFloor(roomId);
  }

  renewFloor(
    roomId: string,
    leaseId: string
  ): Promise<{ renewed: boolean; expiresAt?: string | null }> {
    return radioRepository.renewFloor(roomId, leaseId);
  }

  releaseFloor(roomId: string, leaseId?: string | null): Promise<void> {
    return radioRepository.releaseFloor(roomId, leaseId);
  }

  reconcileRoom(roomId: string): Promise<void> {
    return radioRepository.reconcileRoom(roomId);
  }

  getFloorState(roomId: string): Promise<RadioFloorState | null> {
    return radioRepository.getFloorState(roomId);
  }

  subscribeFloorChanges(
    roomId: string,
    onUpdate: (floor: RadioFloorState) => void,
    onReconcileRequired?: () => void
  ): () => void {
    return radioRepository.subscribeFloorChanges(roomId, onUpdate, onReconcileRequired);
  }
}

export const radioService = new RadioService();
