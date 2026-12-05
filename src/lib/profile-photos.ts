import type { SupabaseClient } from "@supabase/supabase-js";

export type ProfilePhotoData = {
  url: string | null;
  objectKey: string | null;
  changedAt: string | null;
  cooldownUntil: string | null;
};

export async function getProfilePhoto(
  supabase: SupabaseClient,
  userId: string,
): Promise<ProfilePhotoData> {
  const { data: metadata } = await supabase
    .from("profile_photo_assets")
    .select("object_key,changed_at")
    .eq("user_id", userId)
    .maybeSingle();

  const objectKey = metadata?.object_key ?? null;
  const { data: signed } = objectKey
    ? await supabase.storage.from("profile-photos").createSignedUrl(objectKey, 60 * 60)
    : { data: null };

  const changedAt = metadata?.changed_at ?? null;
  const cooldownUntil = changedAt
    ? new Date(new Date(changedAt).getTime() + 30 * 24 * 60 * 60 * 1000).toISOString()
    : null;

  return { url: signed?.signedUrl ?? null, objectKey, changedAt, cooldownUntil };
}

export type ProfilePhotoListItem = { url: string; objectKey: string };

export async function getProfilePhotos(
  supabase: SupabaseClient,
  userIds: string[],
): Promise<Map<string, ProfilePhotoListItem>> {
  if (!userIds.length) return new Map();
  const { data } = await supabase
    .from("profile_photo_assets")
    .select("user_id,object_key")
    .in("user_id", userIds);
  const entries = await Promise.all((data ?? []).map(async (row) => {
    const { data: signed } = await supabase.storage
      .from("profile-photos")
      .createSignedUrl(row.object_key, 60 * 60);
    return [row.user_id, signed?.signedUrl ? { url: signed.signedUrl, objectKey: row.object_key } : null] as const;
  }));
  return new Map(entries.filter((entry): entry is readonly [string, ProfilePhotoListItem] => Boolean(entry[1])));
}
