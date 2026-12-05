import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const BUCKET = "profile-photos";
type StorageAdminClient = {
  storage: {
    from(bucket: string): {
      remove(paths: string[]): PromiseLike<{ error: { message: string } | null }>;
    };
  };
};
const MAX_BYTES = 5 * 1024 * 1024;
const MIME_TO_EXTENSION: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

function json(body: Record<string, unknown>, status = 200) {
  return Response.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store, max-age=0",
      "Pragma": "no-cache",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    },
  });
}

function sha256Hex(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return crypto.subtle.digest("SHA-256", copy.buffer).then((digest) =>
    Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, "0")).join("")
  );
}

function rpcRow(data: unknown): Record<string, unknown> | null {
  if (Array.isArray(data)) return (data[0] as Record<string, unknown> | undefined) ?? null;
  if (data && typeof data === "object") return data as Record<string, unknown>;
  return null;
}

async function removeObject(admin: StorageAdminClient, key: string | null) {
  if (!key) return;
  const { error } = await admin.storage.from(BUCKET).remove([key]);
  if (error) {
    // Retry once; Storage deletion is idempotent.
    const retry = await admin.storage.from(BUCKET).remove([key]);
    if (retry.error) throw new Error("No se pudo eliminar la fotografía anterior del almacenamiento.");
  }
}

Deno.serve(async (req: Request) => {
  if (req.headers.has("origin")) return json({ error: "INVALID_REQUEST" }, 403);
  if (!["GET", "POST", "DELETE"].includes(req.method)) {
    return json({ error: "METHOD_NOT_ALLOWED" }, 405);
  }

  const authorization = req.headers.get("authorization");
  if (!authorization?.startsWith("Bearer ")) return json({ error: "UNAUTHORIZED" }, 401);

  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anonKey || !serviceRoleKey) {
    return json({ error: "PHOTO_SERVICE_UNAVAILABLE" }, 503);
  }

  const userClient = createClient(url, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const admin = createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: userData, error: userError } = await userClient.auth.getUser();
  const user = userData?.user;
  if (userError || !user) return json({ error: "UNAUTHORIZED" }, 401);

  const targetHeader = req.headers.get("x-target-user-id");
  const targetFromQuery = new URL(req.url).searchParams.get("user_id");
  const targetUserId = targetHeader ?? targetFromQuery ?? user.id;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(targetUserId)) {
    return json({ error: "INVALID_TARGET" }, 400);
  }

  if (req.method === "GET") {
    const { data: key, error } = await userClient.rpc("get_profile_photo_key", {
      p_target_user_id: targetUserId,
    });
    if (error) return json({ error: "PHOTO_NOT_AUTHORIZED" }, 403);
    if (typeof key !== "string" || !key) return json({ error: "PHOTO_NOT_FOUND" }, 404);

    const etag = `\"${key}\"`;
    const responseHeaders = {
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Profile-Photo-Key": key,
      "ETag": etag,
    };
    if (req.headers.get("if-none-match") === etag) {
      return new Response(null, { status: 304, headers: responseHeaders });
    }

    const { data: photo, error: downloadError } = await admin.storage.from(BUCKET).download(key);
    if (downloadError || !photo) return json({ error: "PHOTO_NOT_FOUND" }, 404);
    return new Response(photo, {
      status: 200,
      headers: {
        ...responseHeaders,
        "Content-Type": photo.type || "application/octet-stream",
        "Content-Disposition": "inline",
      },
    });
  }

  if (req.method === "DELETE") {
    const { data, error } = await userClient.rpc("set_profile_photo_key", {
      p_target_user_id: targetUserId,
      p_photo_key: null,
      p_photo_sha256: null,
    });
    if (error) {
      const status = error.message?.includes("PROFILE_PHOTO_COOLDOWN_ACTIVE") ? 429 : 403;
      return json({ error: status === 429 ? "PHOTO_CHANGE_COOLDOWN" : "PHOTO_NOT_AUTHORIZED" }, status);
    }
    const row = rpcRow(data);
    if (!row) return json({ error: "PHOTO_UPDATE_FAILED" }, 500);
    if (row.unchanged !== true && typeof row.old_photo_key === "string") {
      try {
        await removeObject(admin, row.old_photo_key);
      } catch {
        return json({ error: "PHOTO_REMOVED_BUT_OLD_FILE_CLEANUP_FAILED" }, 502);
      }
    }
    return json({
      photo_key: row.new_photo_key ?? null,
      updated_at: row.changed_at ?? null,
      unchanged: row.unchanged === true,
    });
  }

  const mimeType = (req.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  const extension = MIME_TO_EXTENSION[mimeType];
  if (!extension) return json({ error: "UNSUPPORTED_IMAGE_TYPE" }, 415);

  const contentLength = Number(req.headers.get("content-length") ?? "0");
  if (contentLength > MAX_BYTES) return json({ error: "IMAGE_TOO_LARGE" }, 413);

  const bytes = new Uint8Array(await req.arrayBuffer());
  if (bytes.length === 0 || bytes.length > MAX_BYTES) {
    return json({ error: bytes.length > MAX_BYTES ? "IMAGE_TOO_LARGE" : "EMPTY_IMAGE" }, bytes.length > MAX_BYTES ? 413 : 400);
  }

  const hash = await sha256Hex(bytes);
  const { data: currentAsset, error: currentAssetError } = await userClient
    .from("profile_photo_assets")
    .select("object_key,sha256,changed_at")
    .eq("user_id", targetUserId)
    .maybeSingle();
  if (currentAssetError) return json({ error: "PHOTO_NOT_AUTHORIZED" }, 403);

  if (targetUserId !== user.id) {
    const { data: canManage, error: permissionError } = await userClient.rpc("is_profile_photo_admin");
    if (permissionError || canManage !== true) return json({ error: "PHOTO_NOT_AUTHORIZED" }, 403);
  }

  const previousKey = typeof currentAsset?.object_key === "string" ? currentAsset.object_key : null;
  if (previousKey && currentAsset?.sha256 === hash) {
    return json({
      photo_key: previousKey,
      sha256: hash,
      updated_at: currentAsset.changed_at ?? null,
      unchanged: true,
    });
  }

  // Older Web uploads predate the SHA-256 column. Compare the actual stored bytes
  // so uploading the same image remains allowed during the 30-day cooldown.
  if (previousKey && !currentAsset?.sha256) {
    const { data: previousPhoto, error: previousPhotoError } = await admin.storage.from(BUCKET).download(previousKey);
    if (!previousPhotoError && previousPhoto) {
      const previousBytes = new Uint8Array(await previousPhoto.arrayBuffer());
      if (await sha256Hex(previousBytes) === hash) {
        const { error: backfillError } = await userClient.rpc("set_profile_photo_key", {
          p_target_user_id: targetUserId,
          p_photo_key: previousKey,
          p_photo_sha256: hash,
        });
        if (backfillError) return json({ error: "PHOTO_METADATA_UPDATE_FAILED" }, 500);
        return json({
          photo_key: previousKey,
          sha256: hash,
          updated_at: currentAsset?.changed_at ?? null,
          unchanged: true,
        });
      }
    }
  }

  const key = targetUserId + "/" + crypto.randomUUID() + "." + extension;
  const { error: uploadError } = await userClient.storage.from(BUCKET).upload(key, bytes, {
    contentType: mimeType,
    cacheControl: "0",
    upsert: false,
  });
  if (uploadError) {
    const message = uploadError.message?.toUpperCase() ?? "";
    if (message.includes("PROFILE_PHOTO_COOLDOWN")) {
      return json({ error: "PHOTO_CHANGE_COOLDOWN" }, 429);
    }
    if (message.includes("ROW-LEVEL SECURITY") || message.includes("NOT AUTHORIZED")) {
      return json({ error: "PHOTO_NOT_AUTHORIZED" }, 403);
    }
    return json({ error: "PHOTO_UPLOAD_FAILED" }, 502);
  }

  // The authenticated Storage trigger has already switched the active object
  // and enforced the cooldown. This RPC attaches the server-computed digest.
  const { data, error } = await userClient.rpc("set_profile_photo_key", {
    p_target_user_id: targetUserId,
    p_photo_key: key,
    p_photo_sha256: hash,
  });
  if (error) {
    // Do not delete the new object: the Storage trigger has made it active.
    return json({ error: "PHOTO_UPLOADED_METADATA_UPDATE_FAILED" }, 500);
  }

  const row = rpcRow(data);
  if (!row) return json({ error: "PHOTO_UPLOADED_METADATA_UPDATE_FAILED" }, 500);

  if (previousKey && previousKey !== key) {
    try {
      await removeObject(admin, previousKey);
    } catch {
      return json({ error: "PHOTO_UPDATED_BUT_OLD_FILE_CLEANUP_FAILED" }, 502);
    }
  }

  return json({
    photo_key: key,
    sha256: hash,
    updated_at: row.changed_at ?? null,
    unchanged: row.unchanged === true,
  });
});
