"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Endereço antigo: Filiais agora é uma aba dentro de Barbearias. */
export default function FiliaisRedirect() {
  const router = useRouter();
  useEffect(() => {
    router.replace("/crm/barbearias?aba=filiais");
  }, [router]);
  return null;
}
