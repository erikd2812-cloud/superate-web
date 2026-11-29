"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "@/app/actions/auth";
import { markCommunityChatRead } from "@/app/actions/community-chat";
import { createClient } from "@/lib/supabase/client";

type Props = { isAdmin: boolean; completedCount: number; unreadCount: number; currentUserId: string };
type IconName = "home" | "book" | "clipboard" | "users" | "inbox" | "award" | "user" | "logout" | "menu" | "close" | "messages";

function Icon({ name }: { name: IconName }) {
  const common = { width: 19, height: 19, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true as const };
  switch (name) {
    case "home": return <svg {...common}><rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="5" rx="1.5"/><rect x="13" y="10" width="8" height="11" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/></svg>;
    case "book": return <svg {...common}><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21z"/><path d="M4 5.5v13A2.5 2.5 0 0 1 6.5 16H20M8 7h8M8 10h7"/></svg>;
    case "clipboard": return <svg {...common}><rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4.5V3h6v1.5M8 10h8M8 14h8M8 18h5"/></svg>;
    case "users": return <svg {...common}><path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM20 8v6M23 11h-6"/></svg>;
    case "inbox": return <svg {...common}><path d="M4 4h16l2 11v5H2v-5z"/><path d="M2 15h6l2 3h4l2-3h6"/></svg>;
    case "award": return <svg {...common}><circle cx="12" cy="8" r="6"/><path d="m8.2 13-1.2 8 5-2.5 5 2.5-1.2-8M9.5 8l1.7 1.7L14.8 6"/></svg>;
    case "user": return <svg {...common}><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>;
    case "logout": return <svg {...common}><path d="M10 17l5-5-5-5M15 12H3"/><path d="M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6"/></svg>;
    case "menu": return <svg {...common}><path d="M3 6h18M3 12h18M3 18h18"/></svg>;
    case "close": return <svg {...common}><path d="m6 6 12 12M18 6 6 18"/></svg>;
    case "messages": return <svg {...common}><path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8A8.5 8.5 0 0 1 8.7 3.9a8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8z"/></svg>;
  }
}

export default function SidebarNav({ isAdmin, completedCount, unreadCount, currentUserId }: Props) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [activeHash, setActiveHash] = useState("");
  const [unread, setUnread] = useState(unreadCount);
  useEffect(() => {
    const syncHash = () => setActiveHash(window.location.hash);
    syncHash();
    window.addEventListener("hashchange", syncHash);
    return () => window.removeEventListener("hashchange", syncHash);
  }, []);
  const close = () => setOpen(false);
  useEffect(() => setUnread(unreadCount), [unreadCount]);
  useEffect(() => {
    const supabase = createClient();
    const channel = supabase.channel("community-sidebar-unread").on(
      "postgres_changes",
      { event: "INSERT", schema: "public", table: "community_messages" },
      (payload) => {
        const row = payload.new as { author_user_id?: string };
        if (pathname !== "/app/chat" && row.author_user_id !== currentUserId) setUnread((value) => value + 1);
      },
    ).subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [currentUserId, pathname]);
  const active = (href: string) => {
    const [path, hash] = href.split("#");
    if (hash) return pathname === path && activeHash === `#${hash}`;
    if (path === "/app") return pathname === path && activeHash !== "#catalog-title";
    return pathname === path || pathname.startsWith(path + "/");
  };
  const navLink = (href: string, label: string, icon: IconName, count?: number) => (
    <Link href={href} onClick={() => { setActiveHash(href.includes("#") ? `#${href.split("#")[1]}` : ""); close(); }} className={`sidebar-link ${active(href) ? "is-active" : ""}`}>
      <Icon name={icon}/><span>{label}</span>{typeof count === "number" ? <span className="sidebar-count">{count}</span> : null}
    </Link>
  );

  return (
    <>
      <button className="sidebar-mobile-toggle" type="button" aria-label={open ? "Cerrar menú" : "Abrir menú"} aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name={open ? "close" : "menu"}/>
      </button>
      {open ? <button className="sidebar-backdrop" aria-label="Cerrar menú" onClick={close}/> : null}
      <aside className={`app-sidebar ${open ? "sidebar-open" : ""}`}>
        <Link href="/app" className="sidebar-brand" onClick={close}>
          <img src="/superate-logo.png" alt="Supérate" width="42" height="42"/>
          <span>supérate</span>
        </Link>
        <div className="sidebar-divider"/>
        <p className="sidebar-section-label">MENÚ PRINCIPAL</p>
        <nav className="sidebar-navigation" aria-label="Menú principal">
          {navLink("/app", "Inicio", "home")}
          {navLink("/app#catalog-title", "Especialidades", "book")}
          {navLink("/app/solicitudes", "Mis solicitudes", "clipboard")}
          {navLink("/app/completadas", "Completadas", "award", completedCount)}
          <Link href="/app/chat" onClick={() => { setUnread(0); void markCommunityChatRead(); close(); }} className={`sidebar-link ${active("/app/chat") ? "is-active" : ""}`}>
            <Icon name="messages"/><span>Chat grupal</span>{unread > 0 ? <span className="sidebar-count">{unread > 99 ? "99+" : unread}</span> : null}
          </Link>
        </nav>
        {isAdmin ? (
          <>
            <div className="sidebar-divider sidebar-admin-divider"/>
            <p className="sidebar-section-label">ADMINISTRACIÓN</p>
            <nav className="sidebar-navigation" aria-label="Administración">
              {navLink("/admin/usuarios", "Gestión de usuarios", "users")}
              {navLink("/admin/solicitudes", "Solicitudes recibidas", "inbox")}
            </nav>
          </>
        ) : null}
        <div className="sidebar-bottom">
          <div className="sidebar-divider"/>
          {navLink("/app/cuenta", "Mi cuenta", "user")}
          <form action={signOut}>
            <button className="sidebar-link sidebar-logout" type="submit"><Icon name="logout"/><span>Cerrar sesión</span></button>
          </form>
        </div>
      </aside>
    </>
  );
}
