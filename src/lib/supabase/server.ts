import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import type { User as SupabaseAuthUser } from "@supabase/supabase-js";
import { getSupabasePublicEnv } from "./env";

export async function createSupabaseServerClient() {
  const { url, anonKey } = getSupabasePublicEnv();
  const cookieStore = await cookies();

  return createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Called from a Server Component where mutating cookies is not allowed;
          // middleware handles refreshing the session cookie on navigation.
        }
      },
    },
  });
}

/**
 * Verifies the user's JWT directly with Supabase Auth via `getUser()`.
 * NEVER trusts `getSession()` on the server (SECURITY_TENANCY.md §1).
 */
export async function getAuthenticatedSupabaseUser(): Promise<SupabaseAuthUser | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) {
    return null;
  }
  return data.user;
}
