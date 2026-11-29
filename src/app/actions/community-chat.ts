"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

type ChatActionResult = { ok: true } | { ok: false; error: string };

function messageError(error: { message?: string } | null): string {
  return error?.message || "No se pudo completar la acción. Inténtalo de nuevo.";
}

export async function sendCommunityMessage(
  body: string,
  replyToId: number | null,
  isAnnouncement: boolean,
): Promise<ChatActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("community_send_message", {
    p_body: body,
    p_reply_to_id: replyToId,
    p_is_announcement: isAnnouncement,
  });
  if (error) return { ok: false, error: messageError(error) };
  revalidatePath("/app/chat");
  return { ok: true };
}

export async function editCommunityMessage(
  messageId: number,
  body: string,
): Promise<ChatActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("community_edit_message", {
    p_message_id: messageId,
    p_body: body,
  });
  if (error) return { ok: false, error: messageError(error) };
  revalidatePath("/app/chat");
  return { ok: true };
}

export async function deleteCommunityMessage(messageId: number): Promise<ChatActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("community_delete_message", {
    p_message_id: messageId,
  });
  if (error) return { ok: false, error: messageError(error) };
  revalidatePath("/app/chat");
  return { ok: true };
}

export async function toggleCommunityReaction(
  messageId: number,
  emoji: string,
): Promise<{ ok: true; active: boolean } | { ok: false; error: string }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("community_toggle_reaction", {
    p_message_id: messageId,
    p_emoji: emoji,
  });
  if (error) return { ok: false, error: messageError(error) };
  return { ok: true, active: Boolean(data) };
}

export async function pinCommunityMessage(
  messageId: number,
  pinned: boolean,
): Promise<ChatActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("community_pin_message", {
    p_message_id: messageId,
    p_pinned: pinned,
  });
  if (error) return { ok: false, error: messageError(error) };
  revalidatePath("/app/chat");
  return { ok: true };
}

export async function setCommunityUserRestriction(
  userId: string,
  action: "mute" | "unmute" | "block" | "unblock",
  mutedUntil: string | null = null,
): Promise<ChatActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("community_set_user_restriction", {
    p_user_id: userId,
    p_action: action,
    p_muted_until: mutedUntil,
    p_reason: null,
  });
  if (error) return { ok: false, error: messageError(error) };
  revalidatePath("/app/chat");
  return { ok: true };
}

export async function markCommunityChatRead(): Promise<void> {
  const supabase = await createClient();
  await supabase.rpc("community_mark_chat_read");
}
