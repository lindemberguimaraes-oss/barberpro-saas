"use client";

import React, { createContext, useContext } from "react";
import type { UserProfile } from "@/types/database";

export interface CrmSession {
  profile: UserProfile;
  shopName: string;
}

const CrmSessionContext = createContext<CrmSession | null>(null);

export const CrmSessionProvider = CrmSessionContext.Provider;

export function useCrmSession(): CrmSession {
  const ctx = useContext(CrmSessionContext);
  if (!ctx) throw new Error("useCrmSession deve ser usado dentro do layout do CRM.");
  return ctx;
}

export function PageLoading({ label = "Carregando..." }: { label?: string }) {
  return (
    <div className="flex items-center justify-center py-24 text-sm text-gray-400">{label}</div>
  );
}

export function PageError({ message }: { message: string }) {
  return (
    <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-300">
      {message}
    </div>
  );
}
