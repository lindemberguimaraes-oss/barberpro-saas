"use client";

import { apiFetch } from "@/lib/api-client";
import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Eye, EyeOff, Loader2 } from "lucide-react";
import { BarberProLogo } from "@/components/brand/BarberProLogo";
import { createClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setLoading(true);

    try {
      const supabase = createClient();
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });

      if (error) {
        setErrorMsg("E-mail ou senha inválidos.");
        return;
      }

      try {
        await apiFetch("/api/crm/session-track", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isLogin: true })
        });
        if (data.user?.id && typeof window !== "undefined") {
          window.sessionStorage.setItem(`crm_session_tracked_${data.user.id}`, "1");
        }
      } catch {
        // Tracking error should never block login
      }

      const redirect = new URLSearchParams(window.location.search).get("redirect");
      router.push(redirect && redirect.startsWith("/crm") ? redirect : "/crm/dashboard");
      router.refresh();
    } catch {
      setErrorMsg("Falha ao conectar com o serviço de autenticação.");
    } finally {
      setLoading(false);
    }
  }

  const inputCls =
    "w-full rounded-xl bg-ink-900 border border-line px-4 py-3 text-[15px] text-bone placeholder:text-gray-500 transition focus:outline-none focus:border-brass focus:ring-2 focus:ring-brass/20";

  return (
    <div className="min-h-screen grid lg:grid-cols-[1.1fr_1fr] bg-ink-950 text-bone">
      {/* Painel de marca */}
      <aside className="relative isolate hidden lg:flex flex-col justify-between overflow-hidden p-12">
        <img
          src="https://images.unsplash.com/photo-1585747860715-2ba37e788b70?auto=format&fit=crop&w=1400&q=80"
          alt=""
          className="absolute inset-0 -z-10 h-full w-full object-cover"
        />
        <div className="absolute inset-0 -z-10 bg-gradient-to-br from-ink-950/95 via-ink-950/80 to-ink-950/40" />
        <BarberProLogo markClassName="w-10 h-10" />
        <div className="max-w-md space-y-5">
          <h1 className="font-display text-5xl font-semibold leading-[1.05] tracking-tight">
            A rotina da sua barbearia, <span className="text-brass">no ponto certo.</span>
          </h1>
          <p className="text-gray-300 leading-relaxed">
            Agenda, clientes, caixa e comissões da rede inteira em um só lugar, com previsão de faltas
            para você não perder nenhum horário.
          </p>
        </div>
        <p className="text-xs text-gray-500">© {new Date().getFullYear()} BarberPro · Plataforma para barbearias</p>
      </aside>

      {/* Formulário */}
      <main className="flex items-center justify-center px-5 py-12">
        <div className="w-full max-w-sm space-y-8">
          <div className="lg:hidden">
            <BarberProLogo />
          </div>
          <div className="space-y-2">
            <h2 className="font-display text-3xl font-semibold tracking-tight">Entrar na sua conta</h2>
            <p className="text-sm text-gray-400">Acesso para donos, gerentes e barbeiros.</p>
          </div>

          {errorMsg && (
            <div role="alert" className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-300">
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label htmlFor="login-email" className="block text-sm font-medium mb-1.5">
                E-mail
              </label>
              <input
                id="login-email"
                type="email"
                autoComplete="username"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="voce@barbearia.com"
                className={inputCls}
              />
            </div>
            <div>
              <label htmlFor="login-password" className="block text-sm font-medium mb-1.5">
                Senha
              </label>
              <div className="relative">
                <input
                  id="login-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Sua senha"
                  className={`${inputCls} pr-12`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-2 rounded-lg text-gray-400 hover:text-bone"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3.5 rounded-xl bg-brass hover:bg-brass-light text-ink-950 font-semibold flex items-center justify-center gap-2 transition disabled:opacity-50"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" /> Entrando...
                </>
              ) : (
                "Entrar"
              )}
            </button>
          </form>

          <Link
            href="/"
            className="text-sm text-gray-400 hover:text-bone inline-flex items-center gap-1.5 transition"
          >
            <ArrowLeft className="w-4 h-4" /> Voltar para o site de agendamento
          </Link>
        </div>
      </main>
    </div>
  );
}
