"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireAdminPermission } from "@/lib/admin-access";

async function requireUser() {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const userId = typeof data?.claims?.sub === "string" ? data.claims.sub : "";
  if (error || !userId) redirect("/login");
  return { supabase, userId, email: String(data?.claims?.email ?? "").toLowerCase() };
}

export async function submitAppFeedback(formData: FormData) {
  const { supabase } = await requireUser();
  const category = String(formData.get("category") ?? "").trim();
  const subject = String(formData.get("subject") ?? "").trim();
  const body = String(formData.get("body") ?? "").trim();
  if (!["bug", "suggestion", "question", "other"].includes(category) ||
      subject.length < 4 || subject.length > 120 || body.length < 10 || body.length > 5000) {
    redirect("/app/feedback?result=invalid");
  }
  const { error } = await supabase.rpc("submit_app_feedback", {
    p_category: category, p_subject: subject, p_body: body,
  });
  if (error) redirect("/app/feedback?result=error");
  revalidatePath("/app/feedback");
  redirect("/app/feedback?result=submitted");
}

export async function markNotificationRead(formData: FormData) {
  const { supabase } = await requireUser();
  const notificationId = String(formData.get("notification_id") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(notificationId)) redirect("/app/notificaciones");
  await supabase.rpc("mark_notification_read", { p_notification_id: notificationId });
  revalidatePath("/app/notificaciones");
}

export async function markAllNotificationsRead() {
  const { supabase } = await requireUser();
  await supabase.rpc("mark_all_notifications_read");
  revalidatePath("/app/notificaciones");
}

export async function updateAdminFeedback(formData: FormData) {
  const { supabase } = await requireAdminPermission("FEEDBACK", "MANAGE");
  const id = String(formData.get("feedback_id") ?? "");
  const status = String(formData.get("status") ?? "");
  const note = String(formData.get("admin_note") ?? "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(id) || !["open", "in_progress", "resolved", "closed"].includes(status)) redirect("/admin/operaciones?result=invalid");
  const { error } = await supabase.rpc("admin_update_feedback", { p_feedback_id: id, p_status: status, p_admin_note: note || null });
  if (error) redirect("/admin/operaciones?result=error");
  revalidatePath("/admin/operaciones");
}

export async function revokeAdminDeviceSession(formData: FormData) {
  const { supabase } = await requireAdminPermission("SESSIONS", "MANAGE");
  const id = String(formData.get("session_id") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(id) || reason.length < 3) redirect("/admin/operaciones?result=invalid");
  const { error } = await supabase.rpc("admin_revoke_device_session", { p_session_id: id, p_reason: reason });
  if (error) redirect("/admin/operaciones?result=error");
  revalidatePath("/admin/operaciones");
}

export async function revokeAdminAccreditation(formData: FormData) {
  const { supabase } = await requireAdminPermission("ACCREDITATIONS", "MANAGE");
  const requestId = Number(formData.get("request_id"));
  const reason = String(formData.get("reason") ?? "").trim();
  if (!Number.isSafeInteger(requestId) || requestId <= 0 || reason.length < 3) redirect("/admin/operaciones?result=invalid");
  const { error } = await supabase.rpc("admin_revoke_specialty_accreditation", { p_request_id: requestId, p_reason: reason });
  if (error) redirect("/admin/operaciones?result=error");
  revalidatePath("/admin/operaciones");
  revalidatePath("/admin/usuarios");
}

export async function publishAdminAnnouncement(formData: FormData) {
  const { supabase } = await requireAdminPermission("COMMUNICATIONS", "MANAGE");
  const body = String(formData.get("body") ?? "").trim();
  if (body.length < 1 || body.length > 4000) redirect("/admin/operaciones?result=invalid");
  const { error } = await supabase.rpc("admin_publish_announcement", { p_body: body });
  if (error) redirect("/admin/operaciones?result=error");
  revalidatePath("/admin/operaciones");
  revalidatePath("/app/chat");
}

export async function assignAdminRole(formData: FormData) {
  const { supabase } = await requireAdminPermission("USERS", "ADMINISTER");
  const userId = String(formData.get("user_id") ?? "");
  const role = String(formData.get("role") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(userId) || !["USER", "VIEWER", "MODERATOR", "COMMUNICATIONS", "SPECIALTY_MANAGER", "OPERATIONS_ADMIN"].includes(role)) redirect("/admin/operaciones?result=invalid");
  const { error } = await supabase.rpc("assign_admin_role", { p_user_id: userId, p_role: role });
  if (error) redirect("/admin/operaciones?result=error");
  revalidatePath("/admin/operaciones");
  revalidatePath("/admin/usuarios");
}

export async function setAdminUserStatus(formData: FormData) {
  const { supabase } = await requireAdminPermission("USERS", "MANAGE");
  const userId = String(formData.get("user_id") ?? "");
  const status = String(formData.get("status") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();
  const until = String(formData.get("suspended_until") ?? "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(userId) || !["approved", "suspended", "blocked"].includes(status)) redirect("/admin/operaciones?result=invalid");
  const { error } = await supabase.rpc("set_user_access_status_v2", {
    p_user_id: userId, p_status: status, p_reason: reason,
    p_suspended_until: status === "suspended" && until ? new Date(until).toISOString() : null,
  });
  if (error) redirect("/admin/operaciones?result=error");
  revalidatePath("/admin/operaciones");
  revalidatePath("/admin/usuarios");
}

export async function setAdminPermissionOverride(formData: FormData) {
  const { supabase } = await requireAdminPermission("USERS", "ADMINISTER");
  const userId = String(formData.get("user_id") ?? "");
  const area = String(formData.get("area") ?? "");
  const mode = String(formData.get("mode") ?? "");
  const level = String(formData.get("maximum_level") ?? "NONE");
  if (!/^[0-9a-f-]{36}$/i.test(userId) || !["USERS","REGISTRATIONS","SPECIALTIES","ACCREDITATIONS","CHAT","COMMUNICATIONS","NOTIFICATIONS","SESSIONS","REPORTS","RESOURCES","AUDIT","FEEDBACK"].includes(area) || !["DENY","LIMIT"].includes(mode) || !["NONE","VIEW","MANAGE","ADMINISTER"].includes(level)) redirect("/admin/operaciones?result=invalid");
  const { error } = await supabase.rpc("set_admin_permission_override", { p_user_id: userId, p_area: area, p_mode: mode, p_maximum_level: level });
  if (error) redirect("/admin/operaciones?result=error");
  revalidatePath("/admin/operaciones");
}

export async function clearAdminPermissionOverride(formData: FormData) {
  const { supabase } = await requireAdminPermission("USERS", "ADMINISTER");
  const userId = String(formData.get("user_id") ?? "");
  const area = String(formData.get("area") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(userId)) redirect("/admin/operaciones?result=invalid");
  const { error } = await supabase.rpc("clear_admin_permission_override", { p_user_id: userId, p_area: area });
  if (error) redirect("/admin/operaciones?result=error");
  revalidatePath("/admin/operaciones");
}

export async function assignAdminPermissionGroup(formData: FormData) {
  const { supabase } = await requireAdminPermission("USERS", "ADMINISTER");
  const userId = String(formData.get("user_id") ?? "");
  const groupId = String(formData.get("group_id") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(userId) || !/^[0-9a-f-]{36}$/i.test(groupId)) redirect("/admin/operaciones?result=invalid");
  const { error } = await supabase.rpc("assign_admin_permission_group", { p_user_id: userId, p_group_id: groupId });
  if (error) redirect("/admin/operaciones?result=error");
  revalidatePath("/admin/operaciones");
}

export async function reviewUserAccess(formData: FormData) {
  const { supabase } = await requireAdminPermission("REGISTRATIONS", "MANAGE");
  const userId = String(formData.get("user_id") ?? "");
  const status = String(formData.get("status") ?? "");
  const reviewNote = String(formData.get("review_note") ?? "").trim();
  const privateNote = String(formData.get("private_note") ?? "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(userId) || !["approved", "rejected"].includes(status) || (status === "rejected" && reviewNote.length < 3)) redirect("/admin/registros?result=invalid");
  const { error } = await supabase.rpc("review_user_access_v2", {
    p_user_id: userId, p_status: status, p_review_note: reviewNote || null, p_private_note: privateNote || null,
  });
  if (error) redirect("/admin/registros?result=error");
  revalidatePath("/admin/registros");
  revalidatePath("/admin/usuarios");
}

export async function reviewUserAccessBatch(formData: FormData) {
  const { supabase } = await requireAdminPermission("REGISTRATIONS", "MANAGE");
  const userIds = formData.getAll("user_id").map(value => String(value)).filter(value => /^[0-9a-f-]{36}$/i.test(value));
  const status = String(formData.get("status") ?? "");
  const reviewNote = String(formData.get("review_note") ?? "").trim();
  const privateNote = String(formData.get("private_note") ?? "").trim();
  if (userIds.length < 1 || userIds.length > 100 || !["approved", "rejected"].includes(status) || (status === "rejected" && reviewNote.length < 3)) redirect("/admin/registros?result=invalid");
  const reviews = userIds.map(user_id => ({ user_id, status, review_note: reviewNote || null, private_note: privateNote || null }));
  const { error } = await supabase.rpc("review_user_access_batch", { p_reviews: reviews });
  if (error) redirect("/admin/registros?result=error");
  revalidatePath("/admin/registros");
  revalidatePath("/admin/usuarios");
}
