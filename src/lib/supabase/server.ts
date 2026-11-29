import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { Database } from "./types";
import { env } from "@/constants/env";
import { isSupabaseConfigured, SupabaseConfigurationError } from "./client";

/**
 * Creates a server-side Supabase client for Server Components,
 * Server Actions, and Route Handlers.
 */
export async function createSupabaseServerClient() {
  if (!isSupabaseConfigured()) {
    throw new SupabaseConfigurationError();
  }

  const cookieStore = await cookies();

  return createServerClient<Database>(
    env.supabase.url,
    env.supabase.anonKey,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => {
              cookieStore.set(name, value, options);
            });
          } catch {
            // The `setAll` method was called from a Server Component.
            // This can be ignored if you have middleware refreshing user sessions.
          }
        },
      },
    }
  );
}
