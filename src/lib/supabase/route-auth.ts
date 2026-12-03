import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";
import { headers } from "next/headers";
import { env } from "@/constants/env";
import { isSupabaseConfigured, SupabaseConfigurationError } from "./client";
import { createSupabaseServerClient } from "./server";
import { Database } from "./types";

export interface AuthenticatedRouteContext {
  supabase: SupabaseClient<Database>;
  user: User;
}

/**
 * Authenticates incoming Route Handler requests using either the caller's
 * Supabase `Authorization: Bearer <jwt>` header or SSR cookies, strictly using
 * the public anon key so PostgreSQL RLS and `auth.uid()` evaluate as the real
 * authenticated user (zero service-role bypass).
 */
export async function authenticateRouteRequest(): Promise<AuthenticatedRouteContext | null> {
  if (!isSupabaseConfigured()) {
    throw new SupabaseConfigurationError();
  }

  const reqHeaders = await headers();
  const authHeader = reqHeaders.get("authorization") || reqHeaders.get("Authorization");

  if (authHeader && authHeader.toLowerCase().startsWith("bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token) {
      const supabase = createClient<Database>(env.supabase.url, env.supabase.anonKey, {
        global: {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
        auth: {
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
        },
      });

      const { data, error } = await supabase.auth.getUser(token);
      if (!error && data.user) {
        return { supabase, user: data.user };
      }
      return null;
    }
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) {
    return null;
  }

  return { supabase, user: data.user };
}
