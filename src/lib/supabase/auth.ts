import { SupabaseClient, User } from "@supabase/supabase-js";
import { Database } from "./types";
import { getSupabaseBrowserClient, isSupabaseConfigured } from "./client";

export class SupabaseAuthError extends Error {
  constructor(message = "Anonymous authentication with Supabase failed.") {
    super(message);
    this.name = "SupabaseAuthError";
  }
}

/**
 * In-memory cached user to avoid repeated network roundtrips within the same execution frame.
 */
let cachedUser: User | null = null;
let ongoingAuthPromise: Promise<User> | null = null;
let isAuthListenerInitialized = false;

function initAuthListener(supabase: SupabaseClient<Database>) {
  if (isAuthListenerInitialized || typeof window === "undefined") return;
  try {
    supabase.auth.onAuthStateChange((_event, session) => {
      cachedUser = session?.user || null;
    });
    isAuthListenerInitialized = true;
  } catch {
    // Non-browser or SSR environment
  }
}

/**
 * Ensures an active Supabase anonymous session exists for the visitor.
 *
 * 1. Checks existing session in localStorage / cookies.
 * 2. If present, returns the authenticated user.
 * 3. If absent or expired, issues an anonymous sign-in (`signInAnonymously`).
 * 4. Preserves the anonymous user UID across page navigations and refreshes.
 * 5. Uses a promise mutex to prevent concurrent duplicate anonymous account creations.
 */
export async function getOrCreateAnonymousSession(
  client?: SupabaseClient<Database>
): Promise<User> {
  const supabase = client || getSupabaseBrowserClient(true);
  if (!supabase) {
    throw new SupabaseAuthError("Supabase browser client is unavailable.");
  }

  initAuthListener(supabase);

  // 1. Check in-memory cache
  if (cachedUser) {
    return cachedUser;
  }

  // 2. Reuse ongoing in-flight promise to prevent race-condition duplicate sign-ins
  if (ongoingAuthPromise) {
    return ongoingAuthPromise;
  }

  ongoingAuthPromise = (async () => {
    try {
      // 3. Check existing persisted session
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (!sessionError && sessionData.session?.user) {
        cachedUser = sessionData.session.user;
        return cachedUser;
      }

      // 4. Perform anonymous sign-in
      const { data: authData, error: authError } = await supabase.auth.signInAnonymously();

      if (authError || !authData.user) {
        const errorMsg = authError?.message || "Failed to establish anonymous guest identity.";
        if (
          errorMsg.toLowerCase().includes("anonymous sign-in is disabled") ||
          errorMsg.toLowerCase().includes("provider is disabled")
        ) {
          throw new SupabaseAuthError(
            "Anonymous sign-in is disabled in your Supabase project. Enable it in Supabase Studio -> Authentication -> Providers -> Anonymous."
          );
        }
        throw new SupabaseAuthError(errorMsg);
      }

      cachedUser = authData.user;
      return cachedUser;
    } catch (err) {
      if (err instanceof SupabaseAuthError) {
        throw err;
      }
      throw new SupabaseAuthError(
        err instanceof Error ? err.message : "Network error during anonymous sign-in."
      );
    } finally {
      ongoingAuthPromise = null;
    }
  })();

  return ongoingAuthPromise;
}

/**
 * Retrieves the current authenticated user if one exists without attempting a new sign-in.
 */
export async function getCurrentUser(
  client?: SupabaseClient<Database>
): Promise<User | null> {
  if (cachedUser) return cachedUser;
  if (!isSupabaseConfigured()) return null;

  const supabase = client || getSupabaseBrowserClient();
  if (!supabase) return null;

  try {
    const { data } = await supabase.auth.getUser();
    if (data.user) {
      cachedUser = data.user;
      return cachedUser;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Clears the cached session.
 */
export function clearAuthCache(): void {
  cachedUser = null;
}
