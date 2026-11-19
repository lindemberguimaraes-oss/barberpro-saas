"use client";

import { apiFetch } from "@/lib/api-client";
import React, { useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Building2,
  CalendarDays,
  Crown,
  ExternalLink,
  Gauge,
  Inbox,
  LogOut,
  Megaphone,
  Palette,
  Scissors,
  ShoppingBag,
  Store,
  UserCog,
  Users,
  Wallet
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { BarberProLogo } from "@/components/brand/BarberProLogo";
import { canOpenCrmPath } from "@/lib/crm-access";
import type { UserProfile } from "@/types/database";

interface CrmSidebarProps {
  profile: UserProfile;
  shopName: string;
}

const ROLE_DISPLAY: Record<string, string> = {
  MASTER: "Proprietário (Master)",
  ADMIN: "Gerente",
  COLABORADOR: "Barbeiro",
  RECEPCIONISTA: "Recepcionista"
};

export default function CrmSidebar({ profile, shopName }: CrmSidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const isManagerOrMaster = profile.role === "MASTER" || profile.role === "ADMIN";
  const isMasterUser = profile.role === "MASTER";

  const navItems = [
    { href: "/crm/dashboard", label: "Visão geral", icon: Gauge },
    { href: "/crm/agenda", label: "Agenda", icon: CalendarDays },
    { href: "/crm/clientes", label: "Clientes", icon: Users },
    { href: "/crm/pdv", label: "Produtos e PDV", icon: ShoppingBag },
    { href: "/crm/financeiro", label: "Caixa", icon: Wallet },
    { href: "/crm/barbearias", label: "Barbearias", icon: Store },
    { href: "/crm/filiais", label: "Filiais", icon: Building2 },
    { href: "/crm/campanhas", label: "Campanhas", icon: Megaphone },
    { href: "/crm/cms", label: "Site e catálogo", icon: Palette },
    { href: "/crm/equipe", label: "Equipe", icon: UserCog },
    { href: "/crm/interessados", label: "Interessados", icon: Inbox }
  ].filter((item) => canOpenCrmPath(profile.role, item.href));

  useEffect(() => {
    const key = `crm_session_tracked_${profile.id}`;
    if (typeof window !== "undefined" && window.sessionStorage.getItem(key)) {
      return;
    }
    if (typeof window !== "undefined") {
      window.sessionStorage.setItem(key, "1");
    }
    void apiFetch("/api/crm/session-track", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isLogin: false })
    }).catch(() => {});
  }, [profile.id]);

  async function handleLogout() {
    if (typeof window !== "undefined") {
      window.sessionStorage.removeItem(`crm_session_tracked_${profile.id}`);
    }
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  const initials = profile.full_name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");

  return (
    <aside className="w-full lg:w-64 lg:h-screen lg:sticky lg:top-0 bg-ink-900 border-b lg:border-b-0 lg:border-r border-line flex flex-col shrink-0">
      <div className="px-5 pt-5 pb-4 flex items-center justify-between gap-3">
        <BarberProLogo subtitle={shopName} />
      </div>

      <nav className="px-3 flex lg:flex-col gap-1 overflow-x-auto bp-no-scrollbar pb-3 lg:pb-0 lg:flex-1" aria-label="Menu do CRM">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`relative px-3 py-2.5 rounded-lg text-sm flex items-center gap-3 whitespace-nowrap transition ${
                active
                  ? "bg-brass/10 text-bone font-medium"
                  : "text-gray-400 hover:text-bone hover:bg-ink-800"
              }`}
            >
              {active && <span className="hidden lg:block absolute left-0 top-2 bottom-2 w-0.5 rounded-full bg-brass" />}
              <Icon className={`w-4 h-4 shrink-0 ${active ? "text-brass" : ""}`} />
              {item.label}
            </Link>
          );
        })}
      </nav>

      <div className="hidden lg:block p-3 border-t border-line">
        <div className="flex items-center gap-3 px-2 py-2">
          <span className="w-9 h-9 rounded-full bg-ink-700 text-brass grid place-items-center text-sm font-semibold shrink-0">
            {isMasterUser ? <Crown className="w-4 h-4" /> : initials || <Scissors className="w-4 h-4" />}
          </span>
          <div className="min-w-0">
            <div className="text-sm font-medium truncate">{profile.full_name}</div>
            <div className="text-[11px] text-gray-500">{ROLE_DISPLAY[profile.role] || profile.role}</div>
          </div>
        </div>
        <div className="mt-1 grid grid-cols-2 gap-1">
          <Link
            href="/"
            target="_blank"
            className="px-2 py-2 rounded-lg text-xs text-gray-400 hover:text-bone hover:bg-ink-800 flex items-center justify-center gap-1.5 transition"
          >
            <ExternalLink className="w-3.5 h-3.5" /> Ver site
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="px-2 py-2 rounded-lg text-xs text-gray-400 hover:text-red-300 hover:bg-red-500/10 flex items-center justify-center gap-1.5 transition"
          >
            <LogOut className="w-3.5 h-3.5" /> Sair
          </button>
        </div>
      </div>
    </aside>
  );
}
