import "jsr:@supabase/functions-js/edge-runtime.d.ts";

// Filled with the first production keypair's public half after the one-time Vault bootstrap.
const PINNED_PUBLIC_KEY_DER_BASE64 = "MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA3EbdwgqVsGYj3LP99v7nVGcOYkzQQ08LnlKz+oHj0/gGZyzF/SmgLYuoJzspTg7gDvFYlh9q19hT72UUUBw3pgK4e+LWXvkUUpGc6RGW2iS6w/qIRcIxiJCp+RRknujOUvmMo257MdRJerTWcAZIQrVA+gNSrJGqoIHQ5rIB97Peg5ypDnatpy93mODkYaMCc/sfMYEFCZc+ko5qs3NjVz+W6Av4p0UgqrkoduXmoz93zDWze/Voodo/scQaoQ9HC7b8GbkCeW9LQlURhn2MMhBa852OGPLiqAagjaQgGqorJO8sc9RmAQn8xgjuRt7CEOEkvSLBD+ci/jN6bQZJpwIDAQAB";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
};

const PAGE_SIZE = 500;
const MAX_CATALOG_ROWS = 50000;

async function fetchAllRows<T>(url: string, headers: Record<string, string>): Promise<T[]> {
  const rows: T[] = [];
  for (let start = 0; ; start += PAGE_SIZE) {
    if (start >= MAX_CATALOG_ROWS) throw new Error("Catalog exceeds the supported row limit.");
    const response = await fetch(url, {
      headers: {
        ...headers,
        "Range-Unit": "items",
        Range: `${start}-${start + PAGE_SIZE - 1}`,
      },
    });
    if (!response.ok) throw new Error(`Catalog query failed: HTTP ${response.status}`);
    const page = await response.json() as T[];
    rows.push(...page);
    if (page.length < PAGE_SIZE) return rows;
  }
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


function encodeBase64(bytes: ArrayBuffer): string {
  return btoa(String.fromCharCode(...new Uint8Array(bytes)));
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
  if (PINNED_PUBLIC_KEY_DER_BASE64 && pair.publicKeyDerBase64 !== PINNED_PUBLIC_KEY_DER_BASE64) {
    throw new Error("Vault catalog public key does not match the key pinned in the function.");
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

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (request.method !== "GET") return new Response(JSON.stringify({ error: "Method not allowed" }), { status: 405, headers: cors });

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !serviceKey) {
      throw new Error("Required Supabase server configuration is missing.");
    }

    const headers = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` };
    const signingKeys = await loadSigningKeyPair(supabaseUrl, serviceKey, "catalog", 2048);
    const [catalogRows, manifestRows, stateRows] = await Promise.all([
      fetchAllRows<{ code: string }>(
        `${supabaseUrl}/rest/v1/specialties?select=code&order=code.asc`,
        headers,
      ),
      fetchAllRows<{
        specialty_code: string;
        sha256: string;
        catalog_version: number;
      }>(
        `${supabaseUrl}/rest/v1/app_badge_manifest?select=specialty_code,sha256,catalog_version&order=specialty_code.asc`,
        headers,
      ),
      fetchAllRows<{ version: number }>(
        `${supabaseUrl}/rest/v1/app_catalog_state?select=version&singleton=eq.true`,
        headers,
      ),
    ]);
    if (catalogRows.length === 0 || catalogRows.length !== manifestRows.length) {
      throw new Error(`Catalog and manifest row counts do not match: ${catalogRows.length} and ${manifestRows.length}.`);
    }
    if (stateRows.length !== 1 || !Number.isSafeInteger(stateRows[0].version) || stateRows[0].version <= 0) {
      throw new Error("Catalog version state is missing or invalid.");
    }
    const catalogVersion = stateRows[0].version;
    if (manifestRows.some((row) => row.catalog_version !== catalogVersion)) {
      throw new Error("The stored badge manifest is not for the current catalog version.");
    }

    const catalogCodes = catalogRows.map((row) => row.code).sort();
    const entries = manifestRows.map((row) => ({
      specialtyCode: row.specialty_code,
      sha256: row.sha256.toLowerCase(),
    }));
    const manifestCodes = entries.map((entry) => entry.specialtyCode).sort();
    if (
      new Set(catalogCodes).size !== catalogCodes.length ||
      new Set(manifestCodes).size !== manifestCodes.length ||
      catalogCodes.some((code, index) => code !== manifestCodes[index])
    ) {
      throw new Error("The stored badge manifest does not cover the exact current catalog.");
    }
    if (entries.some((entry) =>
      !/^[A-Z]{2}[0-9]{3}$/.test(entry.specialtyCode) ||
      !/^[a-f0-9]{64}$/.test(entry.sha256)
    )) throw new Error("The stored badge manifest contains invalid entries.");

    const { privateKey, publicKey } = signingKeys;
    const canonical = `${catalogVersion}\n` + entries
      .slice()
      .sort((a, b) => a.specialtyCode.localeCompare(b.specialtyCode))
      .map((entry) => `${entry.specialtyCode}:${entry.sha256}\n`)
      .join("");
    const signature = await crypto.subtle.sign(
      "RSASSA-PKCS1-v1_5",
      privateKey,
      new TextEncoder().encode(canonical),
    );
    const keyMatchesAndroid = await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      publicKey,
      signature,
      new TextEncoder().encode(canonical),
    );
    if (!keyMatchesAndroid) {
      throw new Error("APK_CATALOG_PRIVATE_KEY does not match the Android pinned public key.");
    }
    const signatureBase64 = btoa(String.fromCharCode(...new Uint8Array(signature)));
    return new Response(JSON.stringify({
      catalogVersion,
      entries,
      signature: signatureBase64,
      publicKeyDerBase64: signingKeys.publicKeyDerBase64,
    }), { headers: cors });
  } catch (error) {
    return new Response(JSON.stringify({ error: error instanceof Error ? error.message : "Manifest generation failed." }), {
      status: 500,
      headers: cors,
    });
  }
});
