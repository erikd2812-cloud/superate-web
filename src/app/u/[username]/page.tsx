import { notFound } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata({ params }: { params: Promise<{ username: string }> }) {
  const { username } = await params;
  return { title: `Perfil de @${username} · Supérate`, robots: { index: false, follow: false } };
}

export default async function PublicUserPage({ params }: { params: Promise<{ username: string }> }) {
  const { username } = await params;
  if (!/^[a-z0-9_]{3,20}$/i.test(username)) notFound();
  const supabase = await createClient();
  const { data: displayName, error } = await supabase.rpc("get_public_profile_name", { p_username: username.toLowerCase() });
  if (error || typeof displayName !== "string" || !displayName.trim()) notFound();
  return (
    <main className="auth-shell">
      <Link className="auth-brand" href="/">supérate</Link>
      <section className="auth-card">
        <p className="eyebrow">PERFIL PÚBLICO</p>
        <h1>{displayName}</h1>
        <p className="auth-intro">@{username.toLowerCase()}</p>
      </section>
    </main>
  );
}
