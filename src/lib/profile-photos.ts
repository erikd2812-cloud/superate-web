import type { SupabaseClient } from "@supabase/supabase-js";

export type ProfilePhotoData = {
  url: string | null;
  changedAt: string | null;
  cooldownUntil: string | null;
};

export async function getProfilePhoto(
  supabase: SupabaseClient,
  userId: string,
): Promise<ProfilePhotoData> {
  const { data: metadata } = await supabase
    .from("profile_photo_metadata")
    .select("changed_at")
    .eq("user_id", userId)
    .maybeSingle();

  const { data: signed } = await supabase.storage
    .from("profile-photos")
    .createSignedUrl(`${userId}/avatar`, 60 * 60);

  const changedAt = metadata?.changed_at ?? null;
  const cooldownUntil = changedAt
    ? new Date(new Date(changedAt).getTime() + 30 * 24 * 60 * 60 * 1000).toISOString()
    : null;

  return { url: signed?.signedUrl ?? null, changedAt, cooldownUntil };
}

export async function getProfilePhotos(
  supabase: SupabaseClient,
  userIds: string[],
): Promise<Map<string, string>> {
  if (!userIds.length) return new Map();
  const { data } = await supabase
    .from("profile_photo_metadata")
    .select("user_id")
    .in("user_id", userIds);
  const ids = (data ?? []).map((row) => row.user_id);
  const entries = await Promise.all(ids.map(async (id) => {
    const { data: signed } = await supabase.storage
      .from("profile-photos")
      .createSignedUrl(`${id}/avatar`, 60 * 60);
    return [id, signed?.signedUrl ?? ""] as const;
  }));
  return new Map(entries.filter((entry) => Boolean(entry[1])));
}
