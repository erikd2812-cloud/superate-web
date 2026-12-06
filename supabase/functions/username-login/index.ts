import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const allowedOrigins = new Set([
  "https://superate-web.edavid021129.workers.dev",
  "https://feature-usernames-superate-web.edavid021129.workers.dev",
]);


function requestIp(req: Request): string {
  return req.headers.get("cf-connecting-ip")
    ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
    ?? "unknown";
}

async function isRateLimited(admin: ReturnType<typeof createClient>, scope: string, value: string, maxAttempts: number): Promise<boolean> {
  const input = new TextEncoder().encode(scope + ":" + value.trim().toLowerCase());
  const digest = await crypto.subtle.digest("SHA-256", input);
  const keyHash = Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
  const { data, error } = await admin.rpc("consume_auth_rate_limit", {
    p_scope: scope,
    p_key_hash: keyHash,
    p_max_attempts: maxAttempts,
    p_window_seconds: 60,
  });
  if (error) throw error;
  return data !== true;
}

function getCorsHeaders(req: Request) {
  const origin = req.headers.get("origin") ?? "";
  return {
    ...(allowedOrigins.has(origin) ? { "Access-Control-Allow-Origin": origin, "Vary": "Origin" } : {}),
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
}

Deno.serve(async (req: Request) => {
  const corsHeaders = getCorsHeaders(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405, headers: corsHeaders });

  try {
    const { username: rawUsername, password } = await req.json();
    const username = String(rawUsername ?? "").trim().toLowerCase();
    if (!/^[a-z0-9_]{3,20}$/.test(username) || typeof password !== "string" || !password) {
      return Response.json({ error: "INVALID_CREDENTIALS" }, { status: 400, headers: corsHeaders });
    }

    const url = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    try {
      if (await isRateLimited(admin, "username-login-ip", requestIp(req), 8)) {
        return Response.json({ error: "TOO_MANY_ATTEMPTS" }, { status: 429, headers: corsHeaders });
      }
      if (await isRateLimited(admin, "username-login-user", username || "invalid", 5)) {
        return Response.json({ error: "TOO_MANY_ATTEMPTS" }, { status: 429, headers: corsHeaders });
      }
    } catch (rateLimitError) {
      console.error("username-login rate-limit service failed:", rateLimitError);
      return Response.json({ error: "AUTH_SERVICE_UNAVAILABLE" }, { status: 503, headers: corsHeaders });
    }
    const { data: account, error: lookupError } = await admin
      .from("user_access")
      .select("email,status,suspended_until,authorization_version")
      .eq("username", username)
      .maybeSingle();

    if (lookupError || !account?.email) return Response.json({ error: "INVALID_CREDENTIALS" }, { status: 401, headers: corsHeaders });
    if (account.status === "suspended" && account.suspended_until && new Date(account.suspended_until).getTime() <= Date.now()) {
      const { error: refreshError } = await admin.from("user_access").update({
        status: "approved", suspended_until: null, status_reason: null,
        authorization_version: Number(account.authorization_version ?? 1) + 1,
        updated_at: new Date().toISOString(),
      }).eq("username", username).eq("status", "suspended");
      if (refreshError) return Response.json({ error: "INVALID_CREDENTIALS" }, { status: 401, headers: corsHeaders });
      account.status = "approved";
    }
    if (account.status !== "approved") return Response.json({ error: "INVALID_CREDENTIALS" }, { status: 401, headers: corsHeaders });

    const auth = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await auth.auth.signInWithPassword({ email: account.email, password });
    if (error || !data.session) {
      return Response.json({ error: "INVALID_CREDENTIALS" }, { status: 401, headers: corsHeaders });
    }

    return Response.json({
      access_token: data.session.access_token,
      refresh_token: data.session.refresh_token,
    }, { headers: { ...corsHeaders, "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "INVALID_CREDENTIALS" }, { status: 400, headers: corsHeaders });
  }
});
