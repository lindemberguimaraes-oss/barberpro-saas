"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Endereço antigo: Despesas agora é uma aba dentro do Caixa. */
export default function DespesasRedirect() {
  const router = useRouter();
  useEffect(() => {
    router.replace("/crm/financeiro?aba=despesas");
  }, [router]);
  return null;
}
