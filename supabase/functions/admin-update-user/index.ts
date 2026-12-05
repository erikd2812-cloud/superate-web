import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const allowedOrigins = new Set([
  "https://superate-web.edavid021129.workers.dev",
  "https://feature-usernames-superate-web.edavid021129.workers.dev",
]);
const phoneRules: Record<string, { lengths: number[]; prefix: RegExp }> = {
  "+1": { lengths: [10], prefix: /^[2-9]\d{2}[2-9]\d{6}$/ },
  "+34": { lengths: [9], prefix: /^[67]\d{8}$/ },
  "+52": { lengths: [10], prefix: /^[2-9]\d{9}$/ },
  "+53": { lengths: [8], prefix: /^5\d{7}$/ },
  "+54": { lengths: [10, 11], prefix: /^[1-9]\d{9,10}$/ },
  "+55": { lengths: [11], prefix: /^\d{2}9\d{8}$/ },
  "+56": { lengths: [9], prefix: /^9\d{8}$/ },
  "+57": { lengths: [10], prefix: /^3\d{9}$/ },
  "+58": { lengths: [10], prefix: /^4\d{9}$/ },
  "+591": { lengths: [8], prefix: /^[67]\d{7}$/ },
  "+593": { lengths: [9], prefix: /^9\d{8}$/ },
  "+502": { lengths: [8], prefix: /^[3-9]\d{7}$/ },
  "+503": { lengths: [8], prefix: /^[67]\d{7}$/ },
  "+504": { lengths: [8], prefix: /^[3789]\d{7}$/ },
  "+505": { lengths: [8], prefix: /^[578]\d{7}$/ },
  "+506": { lengths: [8], prefix: /^[678]\d{7}$/ },
  "+507": { lengths: [8], prefix: /^6\d{7}$/ },
  "+51": { lengths: [9], prefix: /^9\d{8}$/ },
  "+44": { lengths: [10], prefix: /^7\d{9}$/ },
};

function cors(req: Request) {
  const origin = req.headers.get("origin") ?? "";
  return {
    ...(allowedOrigins.has(origin) ? { "Access-Control-Allow-Origin": origin, Vary: "Origin" } : {}),
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
}

Deno.serve(async (req: Request) => {
  const headers = cors(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "POST") return Response.json({ error: "METHOD_NOT_ALLOWED" }, { status: 405, headers });

  try {
    const authHeader = req.headers.get("Authorization") ?? "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
    if (!token) return Response.json({ error: "UNAUTHORIZED" }, { status: 401, headers });

    const url = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const authClient = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const { data: authData, error: authError } = await authClient.auth.getUser();
    if (authError || !authData.user) return Response.json({ error: "UNAUTHORIZED" }, { status: 401, headers });
    const { data: canManageUsers, error: permissionError } = await authClient.rpc("has_app_permission", {
      p_area: "USERS", p_level: "MANAGE",
    });
    if (permissionError || canManageUsers !== true) return Response.json({ error: "FORBIDDEN" }, { status: 403, headers });

    const body = await req.json();
    const userId = String(body.user_id ?? "");
    const displayName = String(body.display_name ?? "").trim().replace(/\s+/g, " ");
    const publicName = String(body.public_name ?? "").trim().replace(/\s+/g, " ");
    const birthDate = String(body.birth_date ?? "");
    const countryCode = String(body.country_code ?? "");
    const phoneNumber = String(body.phone_number ?? "").replace(/[\s()-]/g, "");
    const newPassword = body.new_password === undefined ? "" : String(body.new_password);
    const username = String(body.username ?? "").trim().toLowerCase();

    if (!/^[0-9a-f-]{36}$/i.test(userId)) return Response.json({ error: "INVALID_USER" }, { status: 400, headers });
    if (!/^[a-z0-9_]{3,20}$/.test(username)) return Response.json({ error: "INVALID_USERNAME" }, { status: 400, headers });
    if (displayName.length < 5 || displayName.length > 100 || displayName.split(/\s+/).length < 2) return Response.json({ error: "INVALID_NAME" }, { status: 400, headers });
    if (!/^[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N} ._'’-]{1,39}$/u.test(publicName)) return Response.json({ error: "INVALID_PUBLIC_NAME" }, { status: 400, headers });
    const date = new Date(`${birthDate}T00:00:00Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate) || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== birthDate || date > new Date()) return Response.json({ error: "INVALID_BIRTH_DATE" }, { status: 400, headers });
    if (!phoneRules[countryCode] || !phoneRules[countryCode].lengths.includes(phoneNumber.length) || !phoneRules[countryCode].prefix.test(phoneNumber)) return Response.json({ error: "INVALID_PHONE" }, { status: 400, headers });
    if (newPassword && newPassword.length < 8) return Response.json({ error: "INVALID_PASSWORD" }, { status: 400, headers });

    const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: target, error: targetError } = await admin.from("user_access").select("user_id").eq("user_id", userId).maybeSingle();
    if (targetError || !target) return Response.json({ error: "USER_NOT_FOUND" }, { status: 404, headers });

    const { error: profileError } = await admin.from("user_access").update({
      display_name: displayName,
      public_name: publicName,
      birth_date: birthDate,
      country_code: countryCode,
      phone_number: phoneNumber,
      username,
    }).eq("user_id", userId);
    if (profileError) {
      if (profileError.code === "23505") return Response.json({ error: "USERNAME_TAKEN" }, { status: 409, headers });
      return Response.json({ error: "PROFILE_UPDATE_FAILED" }, { status: 400, headers });
    }

    if (newPassword) {
      const { error } = await admin.auth.admin.updateUserById(userId, { password: newPassword });
      if (error) return Response.json({ error: "PASSWORD_UPDATE_FAILED_PROFILE_SAVED" }, { status: 400, headers });
    }
    return Response.json({ success: true }, { headers: { ...headers, "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "INVALID_REQUEST" }, { status: 400, headers });
  }
});
