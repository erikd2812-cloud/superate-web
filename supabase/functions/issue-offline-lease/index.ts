import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const MAX_LEASE_MILLIS = 7 * 24 * 60 * 60 * 1000;
const OFFLINE_LEASE_PUBLIC_KEY_DER_BASE64 = "MIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEAnO6RQdqI/QpQ3xNjoAAyqv4VWygsMNIhZMaLprjF3vMExcBwdTZbf6HKUgZF7Iikt5Tf/njAPNXAxVSUMsdS0hp852ybzfMJLurwYwIoRg91lMYYFyilN9UQJcvXRruPHwn999LEI/0g7jP3mDr18IUnZS2++7ZPeR/opHEL80/BqclTj29ru+AVlMBvTZGcUTCuqe71Onuw4vMWK3jIFgk6zDv6DMWXUOnfKVw5XSD5BMiETLWF+vYqm2xQQ4sGA0uju4aOLAYafzTLH7K0h/CpT7NDlBUS0HiXzworLsvcJux4Kr/Xch5PhwcSAbFEmRTjnsSuCiUuaRTsWZhC/b9n3+yteeGAZf4TZk37pQAH1AF2rvD4U5FHtwSQm2S9bkSzyC+qcxRYQfZv/ug1QW9nrcDAv1utjKd5YHtm8zcasApM32IUsRPRg+SVkr557pes7JqsBh2Bj/jv0Gw9iQXrEAvnOxu9rgEl0oMttIBn61/QIoAtfb7TSqJhktSTAgMBAAE=";
const headers = {
  "Content-Type": "application/json",
  "Cache-Control": "no-store, max-age=0",
  "Pragma": "no-cache",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function respond(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), { status, headers });
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

function decodeBase64(value: string): Uint8Array {
  const binary = atob(value);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}


async function loadSigningKeyPair(supabaseUrl: string, serviceKey: string, kind: "catalog" | "offline", modulusLength: number) {
  const headers = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, "Content-Type": "application/json" };
  const rpc = async (name: string, body: Record<string, string>) => {
    const response = await fetch(`${supabaseUrl}/rest/v1/rpc/${name}`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`Signing-key Vault RPC failed: ${response.status}`);
    return await response.json();
  };
  let pair = await rpc("get_edge_signing_key_pair", { p_kind: kind }) as {
    privatePem?: string | null;
    publicKeyDerBase64?: string | null;
  };
  if (!pair.privatePem || !pair.publicKeyDerBase64) {
    const generated = await crypto.subtle.generateKey(
      { name: "RSASSA-PKCS1-v1_5", modulusLength, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
      true,
      ["sign", "verify"],
    );
    const privateBase64 = encodeBase64(await crypto.subtle.exportKey("pkcs8", generated.privateKey));
    const publicKeyDerBase64 = encodeBase64(await crypto.subtle.exportKey("spki", generated.publicKey));
    const privatePem = `-----BEGIN PRIVATE KEY-----\n${privateBase64}\n-----END PRIVATE KEY-----`;
    await rpc("set_edge_signing_key_pair", {
      p_kind: kind,
      p_private_pem: privatePem,
      p_public_key_der_base64: publicKeyDerBase64,
    });
    pair = await rpc("get_edge_signing_key_pair", { p_kind: kind }) as {
      privatePem?: string | null;
      publicKeyDerBase64?: string | null;
    };
  }
  if (!pair.privatePem || !pair.publicKeyDerBase64) throw new Error("Production signing keypair could not be initialized.");
  if (OFFLINE_LEASE_PUBLIC_KEY_DER_BASE64 && pair.publicKeyDerBase64 !== OFFLINE_LEASE_PUBLIC_KEY_DER_BASE64) {
    throw new Error("Vault offline-lease public key does not match the key pinned in the function.");
  }
  const privateBase64 = pair.privatePem.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, "");
  const privateKey = await crypto.subtle.importKey(
    "pkcs8",
    toArrayBuffer(decodeBase64(privateBase64)),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const publicKey = await crypto.subtle.importKey(
    "spki",
    toArrayBuffer(decodeBase64(pair.publicKeyDerBase64)),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"],
  );
  return { privateKey, publicKey, publicKeyDerBase64: pair.publicKeyDerBase64 };
}

function encodeBase64(value: ArrayBuffer): string {
  return btoa(String.fromCharCode(...new Uint8Array(value)));
}

function base64UrlToText(value: string): string {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  return new TextDecoder().decode(decodeBase64(normalized + "=".repeat((4 - normalized.length % 4) % 4)));
}

function jwtSessionId(jwt: string): string | null {
  const parts = jwt.split(".");
  if (parts.length !== 3) return null;
  try {
    const claims = JSON.parse(base64UrlToText(parts[1]));
    const sessionId = String(claims.session_id ?? "");
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(sessionId)
      ? sessionId
      : null;
  } catch {
    return null;
  }
}

function canonicalPayload(
  userId: string,
  deviceId: string,
  appSessionId: string,
  issuedAt: number,
  expiresAt: number,
  authorizationVersion: number,
): string {
  return [userId, deviceId, appSessionId, String(issuedAt), String(expiresAt), String(authorizationVersion)]
    .map((part) => `${part.length}:${part}`)
    .join("");
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method === "GET" && new URL(req.url).searchParams.get("health") === "signing-key") {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !serviceKey) return respond({ error: "OFFLINE_LEASE_SERVICE_NOT_CONFIGURED" }, 503);
    try {
      const keys = await loadSigningKeyPair(supabaseUrl, serviceKey, "offline", 3072);
      const challenge = new TextEncoder().encode("superate-offline-signing-health");
      const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", keys.privateKey, challenge);
      const valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", keys.publicKey, signature, challenge);
      if (!valid) throw new Error("Offline signing keypair self-test failed.");
      return respond({ ready: true, publicKeyDerBase64: keys.publicKeyDerBase64 });
    } catch (error) {
      console.error("Offline signing-key health check failed:", error);
      return respond({ error: "OFFLINE_LEASE_SIGNING_KEY_UNAVAILABLE" }, 503);
    }
  }
  if (req.method !== "POST") return respond({ error: "METHOD_NOT_ALLOWED" }, 405);
  if (req.headers.has("origin")) return respond({ error: "INVALID_REQUEST" }, 403);

  const authorization = req.headers.get("authorization") ?? "";
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  if (!match) return respond({ error: "UNAUTHORIZED" }, 401);
  const accessToken = match[1];

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !anonKey || !serviceKey) {
    return respond({ error: "OFFLINE_LEASE_SERVICE_NOT_CONFIGURED" }, 503);
  }

  try {
    const signingKeys = await loadSigningKeyPair(supabaseUrl, serviceKey, "offline", 3072);
    // verify_jwt is enabled at the gateway; this Auth lookup also rejects revoked/invalid sessions.
    const identityResponse = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: { apikey: anonKey, Authorization: `Bearer ${accessToken}` },
    });
    if (!identityResponse.ok) return respond({ error: "UNAUTHORIZED" }, 401);
    const identity = await identityResponse.json() as { id?: string };
    const userId = String(identity.id ?? "");
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(userId)) {
      return respond({ error: "UNAUTHORIZED" }, 401);
    }

    const authSessionId = jwtSessionId(accessToken);
    if (!authSessionId) return respond({ error: "INVALID_AUTH_SESSION" }, 401);

    const payload = await req.json();
    const appSessionId = String(payload?.app_session_id ?? "");
    const deviceId = String(payload?.device_id ?? "");
    const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    if (!uuidPattern.test(appSessionId) || !uuidPattern.test(deviceId)) {
      return respond({ error: "INVALID_DEVICE_SESSION" }, 400);
    }

    const serviceHeaders = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` };
    const rateLimitHash = await sha256Hex(`offline-lease:${userId}:${deviceId}`);
    const rateLimitResponse = await fetch(`${supabaseUrl}/rest/v1/rpc/consume_auth_rate_limit`, {
      method: "POST",
      headers: { ...serviceHeaders, "Content-Type": "application/json" },
      body: JSON.stringify({
        p_scope: "offline-lease-issue",
        p_key_hash: rateLimitHash,
        p_max_attempts: 10,
        p_window_seconds: 60,
      }),
    });
    if (!rateLimitResponse.ok) return respond({ error: "RATE_LIMIT_SERVICE_UNAVAILABLE" }, 503);
    if (await rateLimitResponse.json() !== true) return respond({ error: "TOO_MANY_REQUESTS" }, 429);

    const [accountResponse, deviceResponse] = await Promise.all([
      fetch(
        `${supabaseUrl}/rest/v1/user_access?select=status,authorization_version&user_id=eq.${encodeURIComponent(userId)}`,
        { headers: serviceHeaders },
      ),
      fetch(
        `${supabaseUrl}/rest/v1/app_device_sessions?select=session_id,user_id,device_id,auth_session_id,authorization_version,revoked_at&session_id=eq.${encodeURIComponent(appSessionId)}&user_id=eq.${encodeURIComponent(userId)}&device_id=eq.${encodeURIComponent(deviceId)}&auth_session_id=eq.${encodeURIComponent(authSessionId)}&revoked_at=is.null`,
        { headers: serviceHeaders },
      ),
    ]);
    if (!accountResponse.ok || !deviceResponse.ok) {
      console.error("Offline lease authorization lookup failed", accountResponse.status, deviceResponse.status);
      return respond({ error: "AUTHORIZATION_LOOKUP_FAILED" }, 503);
    }
    const accounts = await accountResponse.json() as Array<{ status: string; authorization_version: number }>;
    const devices = await deviceResponse.json() as Array<{
      user_id: string; device_id: string; auth_session_id: string; authorization_version: number; revoked_at: string | null;
    }>;
    const account = accounts[0];
    const device = devices[0];
    if (!account || account.status !== "approved" || !device || device.revoked_at !== null) {
      return respond({ error: "DEVICE_NOT_AUTHORIZED" }, 403);
    }
    const authorizationVersion = Number(account.authorization_version);
    if (!Number.isSafeInteger(authorizationVersion) || authorizationVersion < 0 ||
        Number(device.authorization_version) !== authorizationVersion) {
      return respond({ error: "AUTHORIZATION_VERSION_MISMATCH" }, 403);
    }

    const now = Date.now();
    const expiresAt = now + MAX_LEASE_MILLIS;
    const signedPayload = canonicalPayload(userId, deviceId, appSessionId, now, expiresAt, authorizationVersion);
    const { privateKey, publicKey } = signingKeys;
    const bytes = new TextEncoder().encode(signedPayload);
    const signatureBuffer = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", privateKey, bytes);
    const signatureValid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", publicKey, signatureBuffer, bytes);
    if (!signatureValid) {
      console.error("OFFLINE_LEASE_PRIVATE_KEY does not match the pinned Android public key.");
      return respond({ error: "OFFLINE_LEASE_SIGNING_KEY_MISMATCH" }, 503);
    }

    return respond({
      user_id: userId,
      device_id: deviceId,
      app_session_id: appSessionId,
      authorization_version: authorizationVersion,
      issued_at_epoch_millis: now,
      expires_at_epoch_millis: expiresAt,
      signed_payload: signedPayload,
      signature: encodeBase64(signatureBuffer),
    });
  } catch (error) {
    console.error("Offline lease issuance failed:", error);
    return respond({ error: "OFFLINE_LEASE_ISSUANCE_FAILED" }, 500);
  }
});
