/**
 * VAYRO Room Code Utility
 * 
 * Generates and normalizes human-readable, unambiguous convoy room codes.
 * Format: VY-XXXXXX (e.g. VY-7K4P9Q)
 * 
 * ALPHABET CONVENTIONS:
 * Excludes easily confusable characters (0/O, 1/I) to ensure effortless verbal
 * communication over radio or phone mounts.
 * 
 * ARCHITECTURAL NOTICE:
 * Client-side room code generation checks local collisions against currently stored
 * rooms only. In Phase 05, authoritative global uniqueness and race-condition safety
 * will be enforced by Supabase database unique constraints and edge functions.
 */

const CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const CODE_BODY_LENGTH = 6;
export const ROOM_CODE_PREFIX = "VY-";
export const ROOM_CODE_REGEX = /^VY-[2-9A-HJ-NP-Z]{6}$/;

/**
 * Generates a cryptographically random VAYRO room code.
 * Example output: "VY-7K4P9Q"
 */
export function generateRoomCode(): string {
  const bytes = new Uint8Array(CODE_BODY_LENGTH);
  if (typeof window !== "undefined" && window.crypto) {
    window.crypto.getRandomValues(bytes);
  } else {
    // Node / SSR fallback
    for (let i = 0; i < CODE_BODY_LENGTH; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }

  let code = "";
  for (let i = 0; i < CODE_BODY_LENGTH; i++) {
    const charIndex = bytes[i] % CODE_ALPHABET.length;
    code += CODE_ALPHABET[charIndex];
  }

  return `${ROOM_CODE_PREFIX}${code}`;
}

/**
 * Normalizes user-entered room codes.
 * - Trims leading/trailing whitespace
 * - Strips accidental internal spaces
 * - Converts to uppercase
 * - Automatically prepends "VY-" if only the 6-character body was entered
 * - Standardizes formats like "VY 7K4P9Q" or "vy7k4p9q" -> "VY-7K4P9Q"
 */
export function normalizeRoomCode(input: string): string {
  if (!input) return "";

  // 1. Remove all spaces and convert to uppercase
  let cleaned = input.trim().replace(/\s+/g, "").toUpperCase();

  // 2. If it has a prefix with space or missing dash like "VY7K4P9Q", format with dash
  if (cleaned.startsWith("VY") && !cleaned.startsWith(ROOM_CODE_PREFIX)) {
    cleaned = `${ROOM_CODE_PREFIX}${cleaned.slice(2)}`;
  }

  // 3. If user entered only the 6 character body (e.g. "7K4P9Q")
  if (!cleaned.startsWith(ROOM_CODE_PREFIX) && cleaned.length === CODE_BODY_LENGTH) {
    cleaned = `${ROOM_CODE_PREFIX}${cleaned}`;
  }

  return cleaned;
}

/**
 * Validates whether the normalized room code adheres strictly to the VAYRO format.
 */
export function isValidRoomCode(input: string): boolean {
  const normalized = normalizeRoomCode(input);
  return ROOM_CODE_REGEX.test(normalized);
}

/**
 * Formats a raw room code string for display with spaces if needed.
 */
export function formatRoomCodeDisplay(code: string): string {
  return normalizeRoomCode(code);
}
