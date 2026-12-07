import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabasePublishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;

/**
 * Creates a browser Supabase client authenticated with Clerk's JWT via accessToken callback.
 * Supabase Realtime enforces RLS policies using `auth.jwt()->>'sub'`.
 */
export function createAuthenticatedSupabaseClient(
  getToken: () => Promise<string | null>
): SupabaseClient {
  return createClient(supabaseUrl, supabasePublishableKey, {
    accessToken: async () => {
      const token = await getToken();
      return token ?? "";
    },
  });
}
