import { radioRepository, RadioConfigMissingError } from "../repositories/radio-repository";
import { RadioTokenPayload } from "../types";

/**
 * Coordinates short-lived Crew Radio access token acquisition from the trusted
 * server endpoint. Never caches secrets or exposes API keys to the browser.
 */
export class RadioTokenService {
  async fetchToken(input: { roomId?: string; roomCode?: string }): Promise<RadioTokenPayload> {
    if (!input.roomId && !input.roomCode) {
      throw new Error("A valid roomId or roomCode is required to connect to Crew Radio.");
    }

    try {
      return await radioRepository.requestAccessToken(input);
    } catch (err) {
      if (err instanceof RadioConfigMissingError) {
        throw err;
      }
      throw err;
    }
  }
}

export const radioTokenService = new RadioTokenService();
