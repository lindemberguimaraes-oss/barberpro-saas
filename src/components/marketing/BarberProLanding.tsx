"use client";

import React, { useState } from "react";
import {
  ArrowRight,
  BarChart3,
  Brain,
  Building2,
  CalendarCheck,
  CheckCircle2,
  ClipboardCheck,
  Globe,
  Loader2,
  Megaphone,
  Receipt,
  ShieldCheck,
  Users
} from "lucide-react";
import { BarberProLogo } from "@/components/brand/BarberProLogo";
import { apiFetch } from "@/lib/api-client";

const FEATURES = [
  {
    icon: Globe,
    title: "Site de agendamento próprio",
    text: "Cada barbearia ganha um endereço com a sua marca, e cada unidade um site separado. O cliente agenda em menos de um minuto, sem criar conta, e cancela online."
  },
  {
    icon: CalendarCheck,
    title: "Agenda e comanda",
    text: "Agenda do dia por profissional, remarcação, descontos, produtos na comanda e recibo automático por e-mail ao concluir."
  },
  {
    icon: Users,
    title: "Clientes que voltam",
    text: "Histórico de cortes, faltas e gastos. Filtro de quem não volta há 30 dias e cadastro sem duplicidade, mesmo digitando diferente."
  },
  {
    icon: BarChart3,
    title: "Caixa e comissões",
    text: "Serviços, vendas de produtos, comissões por barbeiro e resultado do mês, com exportação para planilha."
  },
  {
    icon: ClipboardCheck,
    title: "Despesas sob controle",
    text: "Contas fixas com vencimento, lançamento rápido de compras e um checklist diário que só fecha quando a recepção responde."
  },
  {
    icon: Megaphone,
    title: "Campanhas com Instagram",
    text: "Crie um cupom e receba a arte do Story e do post prontas, com legenda e link rastreado. Veja quantos agendaram e quanto rendeu."
  },
  {
    icon: Building2,
    title: "Várias unidades",
    text: "Serviços, equipe, caixa e horários por unidade. O dono acompanha todas; cada gerente vê só a sua."
  },
  {
    icon: ShieldCheck,
    title: "Equipe com permissões",
    text: "Perfis de dono, gerente, barbeiro e recepcionista, cada um vendo só o que precisa."
  },
  {
    icon: Brain,
    title: "Alerta de falta",
    text: "Cada agendamento recebe um risco de não comparecimento, para confirmar antes quem costuma faltar."
  }
];

const STEPS = [
  { n: "1", title: "Conversa rápida", text: "Você conta como funciona a sua barbearia: unidades, equipe e serviços." },
  { n: "2", title: "Configuramos tudo", text: "Marca, cores, catálogo com fotos, horários e o endereço do seu site." },
  { n: "3", title: "Divulgue o link", text: "Coloque na bio do Instagram e comece a receber agendamentos no mesmo dia." }
];

export default function BarberProLanding() {
  return (
    <div className="min-h-screen bg-ink-950 text-bone">
      <header className="sticky top-0 z-30 border-b border-line/60 bg-ink-950/85 backdrop-blur">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <BarberProLogo />
          <nav className="flex items-center gap-2 sm:gap-5 text-sm">
            <a href="#recursos" className="hidden sm:inline text-gray-400 hover:text-bone">
              Recursos
            </a>
            <a href="#cliente" className="hidden sm:inline text-gray-400 hover:text-bone">
              Cliente
            </a>
            <a href="/login" className="text-gray-400 hover:text-bone">
              Entrar
            </a>
            <a
              href="#contato"
              className="rounded-xl bg-brass text-ink-950 font-semibold px-3.5 py-2 hover:bg-brass-light transition"
            >
              Quero para minha barbearia
            </a>
          </nav>
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 opacity-60 pointer-events-none" style={{ background: "radial-gradient(60% 60% at 80% 0%, rgb(var(--brass) / 0.18), transparent 70%)" }} />
        <div className="relative max-w-6xl mx-auto px-4 sm:px-6 py-16 sm:py-24 grid lg:grid-cols-[1.1fr_1fr] gap-12 items-center">
          <div className="space-y-6 min-w-0">
            <p className="inline-flex items-center gap-2 rounded-full border border-line px-3 py-1 text-xs text-gray-300">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" /> Sistema completo para barbearias
            </p>
            <h1 className="font-display text-4xl sm:text-6xl font-semibold tracking-tight leading-[1.05]">
              Agenda cheia, caixa no controle e cliente voltando.
            </h1>
            <p className="text-lg text-gray-300 max-w-xl">
              O BarberPro junta site de agendamento com a sua marca, agenda, clientes, caixa, despesas e campanhas
              para Instagram num só lugar — para uma ou várias unidades.
            </p>
            <div className="flex flex-wrap gap-3">
              <a
                href="#contato"
                className="rounded-xl bg-brass text-ink-950 font-semibold px-5 py-3 inline-flex items-center gap-2 hover:bg-brass-light transition"
              >
                Quero para minha barbearia <ArrowRight className="w-4 h-4" />
              </a>
              <a
                href="/c/peaky-blinders"
                className="rounded-xl border border-line px-5 py-3 inline-flex items-center gap-2 text-gray-200 hover:border-gray-500 transition"
              >
                Ver um cliente real
              </a>
            </div>
          </div>
          <HeroMock />
        </div>
      </section>

      {/* Recursos */}
      <section id="recursos" className="border-t border-line/60">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-16 sm:py-20">
          <p className="text-xs uppercase tracking-[0.25em] text-brass">Recursos</p>
          <h2 className="font-display text-3xl sm:text-4xl font-semibold mt-2 max-w-2xl">
            Tudo o que a barbearia usa no dia a dia
          </h2>
          <ul className="mt-10 grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {FEATURES.map((f) => {
              const Icon = f.icon;
              return (
                <li key={f.title} className="rounded-2xl border border-line bg-ink-900 p-5">
                  <Icon className="w-6 h-6 text-brass" />
                  <h3 className="font-semibold mt-3">{f.title}</h3>
                  <p className="text-sm text-gray-400 mt-1.5 leading-relaxed">{f.text}</p>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      {/* Cliente */}
      <section id="cliente" className="border-t border-line/60 bg-ink-900/40">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-16 sm:py-20 grid lg:grid-cols-2 gap-10 items-center">
          <div className="space-y-4">
            <p className="text-xs uppercase tracking-[0.25em] text-brass">Quem já usa</p>
            <h2 className="font-display text-3xl sm:text-4xl font-semibold">Peaky Blinders Barbershop</h2>
            <p className="text-gray-300">
              Duas unidades em Fortaleza e região (Eusébio e Messejana), cada uma com site de agendamento, catálogo,
              equipe e caixa próprios — e o dono acompanhando tudo de um painel só.
            </p>
            <a
              href="/c/peaky-blinders"
              className="inline-flex items-center gap-2 text-brass font-semibold hover:text-brass-light"
            >
              Abrir o site da Peaky Blinders <ArrowRight className="w-4 h-4" />
            </a>
          </div>
          <a
            href="/c/peaky-blinders"
            className="group rounded-2xl border border-line overflow-hidden block"
            style={{ background: "radial-gradient(120% 90% at 50% 0%, #391f2a 0%, #0d0a0c 75%)" }}
          >
            <div className="p-8 text-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="https://cctmbcwqugrygnhysqfb.supabase.co/storage/v1/object/public/barbershop-media/branding/peaky-logo-v2.png"
                alt="Logo Peaky Blinders Barbershop"
                className="w-28 h-28 mx-auto object-contain"
              />
              <p className="font-display text-2xl font-semibold mt-3">Peaky Blinders Barbershop</p>
              <p className="text-xs uppercase tracking-[0.25em] mt-2" style={{ color: "#eabc81" }}>
                Eusébio · Messejana
              </p>
              <p className="text-sm text-white/60 mt-4 group-hover:text-white/80 transition">
                barberpro-saas-2026.web.app/c/peaky-blinders
              </p>
            </div>
          </a>
        </div>
      </section>

      {/* Como começar */}
      <section className="border-t border-line/60">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-16 sm:py-20">
          <p className="text-xs uppercase tracking-[0.25em] text-brass">Como começar</p>
          <ol className="mt-8 grid sm:grid-cols-3 gap-4">
            {STEPS.map((s) => (
              <li key={s.n} className="rounded-2xl border border-line p-5">
                <span className="w-9 h-9 rounded-full bg-brass text-ink-950 font-semibold grid place-items-center">{s.n}</span>
                <h3 className="font-semibold mt-3">{s.title}</h3>
                <p className="text-sm text-gray-400 mt-1">{s.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Contato */}
      <section id="contato" className="border-t border-line/60 bg-ink-900/40">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-16 sm:py-20 grid lg:grid-cols-[1fr_1.2fr] gap-10">
          <div className="space-y-3">
            <p className="text-xs uppercase tracking-[0.25em] text-brass">Contato</p>
            <h2 className="font-display text-3xl sm:text-4xl font-semibold">Quero o BarberPro na minha barbearia</h2>
            <p className="text-gray-300">Deixe seus dados e entramos em contato para montar o seu site e o painel.</p>
            <ul className="text-sm text-gray-400 space-y-2 pt-2">
              {["Site com a sua marca e endereço próprio", "Configuração do catálogo e da equipe", "Uma ou várias unidades"].map((t) => (
                <li key={t} className="flex gap-2">
                  <CheckCircle2 className="w-4 h-4 text-brass mt-0.5 shrink-0" /> {t}
                </li>
              ))}
            </ul>
          </div>
          <LeadForm />
        </div>
      </section>

      <footer className="border-t border-line/60">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 flex flex-wrap items-center justify-between gap-4 text-sm text-gray-500">
          <BarberProLogo markClassName="w-7 h-7" />
          <a href="/login" className="hover:text-bone">
            Área do cliente
          </a>
        </div>
      </footer>
    </div>
  );
}

/** Ilustração do produto feita com o próprio visual do sistema (sem screenshot). */
function HeroMock() {
  const rows = [
    { time: "09:00", name: "Rafael S.", service: "Corte + Barba", tag: "Confirmado", tone: "text-emerald-300 bg-emerald-500/10" },
    { time: "09:45", name: "Lucas M.", service: "Degradê", tag: "Cupom VOLTA10", tone: "text-brass bg-brass/10" },
    { time: "10:30", name: "Pedro A.", service: "Barboterapia", tag: "Risco baixo", tone: "text-sky-300 bg-sky-500/10" }
  ];
  return (
    <div className="relative pb-16" aria-hidden="true">
      <div className="rounded-2xl border border-line bg-ink-900 p-5 pb-8 shadow-2xl">
        <div className="flex items-center justify-between">
          <p className="font-semibold">Agenda de hoje</p>
          <span className="text-xs text-gray-500">Unidade Centro</span>
        </div>
        <ul className="mt-4 space-y-2.5">
          {rows.map((r) => (
            <li key={r.time} className="flex items-center gap-3 rounded-xl bg-ink-800 px-3 py-2.5">
              <span className="text-sm font-semibold text-brass w-12">{r.time}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm truncate">{r.name}</span>
                <span className="block text-xs text-gray-500 truncate">{r.service}</span>
              </span>
              <span className={`text-[11px] px-2 py-0.5 rounded-full whitespace-nowrap ${r.tone}`}>{r.tag}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className="absolute bottom-0 right-4 sm:right-8 rounded-2xl border border-line bg-ink-850 p-4 w-56 shadow-2xl">
        <p className="text-xs text-gray-500 flex items-center gap-1.5">
          <Receipt className="w-3.5 h-3.5" /> Resultado do mês
        </p>
        <p className="font-display text-2xl font-semibold text-emerald-300 mt-1">R$ 18.420</p>
        <p className="text-[11px] text-gray-500">entradas − comissões − despesas</p>
      </div>
    </div>
  );
}

function LeadForm() {
  const [form, setForm] = useState({ name: "", shopName: "", city: "", email: "", phone: "", units: "1", message: "", website: "" });
  const [state, setState] = useState<"idle" | "sending" | "done">("idle");
  const [error, setError] = useState<string | null>(null);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setState("sending");
    try {
      const res = await apiFetch("/api/public/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, units: Number(form.units) || 1 })
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || "Não foi possível enviar agora.");
        setState("idle");
        return;
      }
      setState("done");
    } catch {
      setError("Erro de conexão. Tente novamente.");
      setState("idle");
    }
  }

  if (state === "done") {
    return (
      <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-8 text-center space-y-2" role="status">
        <CheckCircle2 className="w-10 h-10 text-emerald-300 mx-auto" />
        <p className="font-display text-2xl font-semibold">Recebemos seu pedido!</p>
        <p className="text-gray-300 text-sm">Em breve entramos em contato pelo e-mail {form.email}.</p>
      </div>
    );
  }

  const input = "w-full rounded-xl bg-ink-900 border border-line px-3.5 py-2.5 text-sm focus:border-brass outline-none";
  return (
    <form onSubmit={submit} className="rounded-2xl border border-line bg-ink-900 p-5 sm:p-6 grid sm:grid-cols-2 gap-4">
      <Field label="Seu nome">
        <input className={input} value={form.name} onChange={set("name")} required minLength={2} maxLength={120} autoComplete="name" />
      </Field>
      <Field label="Nome da barbearia">
        <input className={input} value={form.shopName} onChange={set("shopName")} required minLength={2} maxLength={120} autoComplete="organization" />
      </Field>
      <Field label="E-mail">
        <input type="email" className={input} value={form.email} onChange={set("email")} required maxLength={160} autoComplete="email" />
      </Field>
      <Field label="Telefone (opcional)">
        <input type="tel" className={input} value={form.phone} onChange={set("phone")} maxLength={30} autoComplete="tel" />
      </Field>
      <Field label="Cidade">
        <input className={input} value={form.city} onChange={set("city")} maxLength={120} autoComplete="address-level2" />
      </Field>
      <Field label="Quantas unidades?">
        <select className={input} value={form.units} onChange={set("units")}>
          {["1", "2", "3", "4", "5", "10"].map((n) => (
            <option key={n} value={n}>
              {n === "10" ? "6 ou mais" : n}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Mensagem (opcional)" wide>
        <textarea className={`${input} min-h-[96px]`} value={form.message} onChange={set("message")} maxLength={1000} />
      </Field>
      {/* Campo-isca contra robôs: pessoas não veem nem preenchem. */}
      <input
        type="text"
        name="website"
        value={form.website}
        onChange={set("website")}
        tabIndex={-1}
        autoComplete="off"
        className="hidden"
        aria-hidden="true"
      />
      {error && <p className="sm:col-span-2 text-sm text-red-400">{error}</p>}
      <button
        type="submit"
        disabled={state === "sending"}
        className="sm:col-span-2 rounded-xl bg-brass text-ink-950 font-semibold py-3 inline-flex items-center justify-center gap-2 hover:bg-brass-light disabled:opacity-60 transition"
      >
        {state === "sending" && <Loader2 className="w-4 h-4 animate-spin" />} Enviar pedido
      </button>
    </form>
  );
}

function Field({ label, wide, children }: { label: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <label className={`space-y-1.5 text-sm ${wide ? "sm:col-span-2" : ""}`}>
      <span className="text-gray-300">{label}</span>
      {children}
    </label>
  );
}
