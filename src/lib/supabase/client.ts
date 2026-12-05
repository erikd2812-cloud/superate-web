import { createBrowserClient } from "@supabase/ssr";
import { getSupabasePublicEnv } from "@/lib/supabase/env";

export function createClient(url?: string, publishableKey?: string) {
  const env = url && publishableKey ? { url, publishableKey } : getSupabasePublicEnv();
  return createBrowserClient(env.url, env.publishableKey);
}
