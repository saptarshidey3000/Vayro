import { createBrowserClient } from "@supabase/ssr";
import { type SupabaseClient } from "@supabase/supabase-js";
import { Database } from "./types";
import { env } from "@/constants/env";

export class SupabaseConfigurationError extends Error {
  constructor(message = "Supabase environment variables (NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY) are missing.") {
    super(message);
    this.name = "SupabaseConfigurationError";
  }
}

let browserClient: SupabaseClient<Database> | null = null;

/**
 * Checks whether Supabase is configured with non-empty public credentials.
 */
export function isSupabaseConfigured(): boolean {
  return Boolean(
    env.supabase.url &&
    env.supabase.anonKey &&
    !env.supabase.url.includes("your-project")
  );
}

/**
 * Returns a singleton browser Supabase client.
 * Safe for use in client components and effects.
 * Returns null or throws SupabaseConfigurationError if unconfigured depending on throwOnMissing.
 */
export function getSupabaseBrowserClient(throwOnMissing = false): SupabaseClient<Database> | null {
  if (typeof window === "undefined") {
    return null;
  }

  if (!isSupabaseConfigured()) {
    if (throwOnMissing) {
      throw new SupabaseConfigurationError(
        "Supabase credentials are not configured in .env.local. Please set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY."
      );
    }
    return null;
  }

  if (!browserClient) {
    browserClient = createBrowserClient<Database>(
      env.supabase.url,
      env.supabase.anonKey
    );
  }

  return browserClient;
}
