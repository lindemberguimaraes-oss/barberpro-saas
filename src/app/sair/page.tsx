"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Loader2, MailX } from "lucide-react";
import { BarberProLogo } from "@/components/brand/BarberProLogo";
import { apiFetch } from "@/lib/api-client";

type State = "idle" | "loading" | "done" | "error";

/** Descadastro de e-mails de promoção (link no rodapé dos e-mails de campanha). */
export default function UnsubscribePage() {
  const [token, setToken] = useState<string | null>(null);
  const [state, setState] = useState<State>("idle");
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    setToken(new URLSearchParams(window.location.search).get("t"));
    document.title = "Sair da lista de promoções";
  }, []);

  async function confirm() {
    if (!token) return;
    setState("loading");
    try {
      const res = await apiFetch("/api/public/unsubscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token })
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setState("error");
        setMessage(json.error || "Não foi possível concluir agora.");
        return;
      }
      setState("done");
    } catch {
      setState("error");
      setMessage("Erro de conexão. Tente novamente.");
    }
  }

  return (
    <main className="min-h-screen bg-ink-950 text-bone flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl border border-line bg-ink-900 p-8 space-y-6">
        <BarberProLogo />
        {state === "done" ? (
          <div className="space-y-3">
            <CheckCircle2 className="w-10 h-10 text-emerald-400" />
            <h1 className="font-display text-2xl font-semibold">Pronto, você saiu da lista.</h1>
            <p className="text-sm text-gray-400">
              Você não vai mais receber e-mails de promoção. Confirmações e recibos dos seus agendamentos continuam
              chegando normalmente.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <MailX className="w-10 h-10 text-brass" />
            <h1 className="font-display text-2xl font-semibold">Parar de receber promoções?</h1>
            <p className="text-sm text-gray-400">
              Confirmações e recibos dos seus agendamentos continuam chegando. Só os e-mails de campanha param.
            </p>
            {!token && <p className="text-sm text-red-400">Link incompleto. Use o link do rodapé do e-mail.</p>}
            {message && <p className="text-sm text-red-400">{message}</p>}
            <button
              type="button"
              onClick={confirm}
              disabled={!token || state === "loading"}
              className="w-full rounded-xl bg-brass text-ink-950 font-semibold py-3 inline-flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {state === "loading" && <Loader2 className="w-4 h-4 animate-spin" />}
              Sim, não quero mais receber
            </button>
          </div>
        )}
        <Link href="/" className="block text-center text-sm text-gray-400 hover:text-bone">
          Ir para o site de agendamento
        </Link>
      </div>
    </main>
  );
}
