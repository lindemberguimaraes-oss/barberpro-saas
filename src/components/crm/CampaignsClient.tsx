"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  Copy,
  Download,
  Instagram,
  Loader2,
  Mail,
  Megaphone,
  Pause,
  Play,
  Plus,
  Trash2,
  X
} from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import {
  AUDIENCE_LABELS,
  CAMPAIGN_AUDIENCES,
  campaignLink,
  formatPct,
  instagramCaption,
  normalizeCampaignCode,
  type CampaignAudience,
  type summarizeCampaign
} from "@/lib/campaigns";
import { ART_SIZES, drawCampaignArt, loadArtImage, type ArtFormat } from "@/lib/campaign-art";

interface BranchLite {
  id: string;
  name: string;
  slug: string | null;
  is_matrix: boolean;
}

interface Campaign {
  id: string;
  branch_id: string | null;
  name: string;
  code: string;
  headline: string;
  message: string;
  discount_pct: number;
  starts_on: string;
  ends_on: string;
  audience: CampaignAudience;
  active: boolean;
  email_sent_at: string | null;
  email_sent_count: number;
  created_at: string;
  results: ReturnType<typeof summarizeCampaign>;
}

interface Overview {
  setupRequired: boolean;
  error?: string;
  today: string;
  canPickAllBranches: boolean;
  shopName: string;
  accentColor: string | null;
  secondaryColor: string | null;
  logoUrl: string | null;
  branches: BranchLite[];
  audienceSizes: Record<CampaignAudience, number>;
  campaigns: Campaign[];
}

const card = "rounded-2xl border border-line bg-ink-800 p-5 sm:p-6";
const input = "w-full rounded-lg bg-ink-900 border border-line px-3 py-2 text-sm focus:border-brass outline-none";
const primary =
  "px-4 py-2.5 rounded-xl bg-brass text-ink-950 font-semibold text-sm hover:bg-brass-light disabled:opacity-50 inline-flex items-center justify-center gap-2 transition";
const ghost =
  "px-3 py-2 rounded-lg border border-line text-sm text-gray-300 hover:text-bone hover:border-gray-500 inline-flex items-center gap-2 transition disabled:opacity-50";

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dm = (iso: string) => iso.split("-").reverse().slice(0, 2).join("/");

function addDays(iso: string, days: number) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function statusOf(c: Campaign, today: string): { label: string; tone: string } {
  if (!c.active) return { label: "Pausada", tone: "bg-gray-500/15 text-gray-300" };
  if (today > c.ends_on) return { label: "Encerrada", tone: "bg-gray-500/15 text-gray-400" };
  if (today < c.starts_on) return { label: "Agendada", tone: "bg-sky-500/15 text-sky-300" };
  return { label: "No ar", tone: "bg-emerald-500/15 text-emerald-300" };
}

export default function CampaignsClient() {
  const [data, setData] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [kitFor, setKitFor] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch("/api/crm/campaigns", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Falha ao carregar campanhas.");
        return;
      }
      setError(null);
      setData(json as Overview);
    } catch {
      setError("Não foi possível conectar à API.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function flash(msg: string) {
    setToast(msg);
    window.setTimeout(() => setToast(null), 3500);
  }

  async function toggle(c: Campaign) {
    setBusyId(c.id);
    const res = await apiFetch(`/api/crm/campaigns/${c.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active: !c.active })
    });
    const json = await res.json().catch(() => ({}));
    setBusyId(null);
    if (!res.ok) return setError(json.error || "Falha ao atualizar.");
    flash(c.active ? "Campanha pausada: o cupom deixa de valer." : "Campanha reativada.");
    void load();
  }

  async function remove(c: Campaign) {
    if (!window.confirm(`Remover a campanha "${c.name}"? Os agendamentos feitos com o cupom continuam na agenda.`)) return;
    setBusyId(c.id);
    const res = await apiFetch(`/api/crm/campaigns/${c.id}`, { method: "DELETE" });
    const json = await res.json().catch(() => ({}));
    setBusyId(null);
    if (!res.ok) return setError(json.error || "Falha ao remover.");
    if (kitFor === c.id) setKitFor(null);
    flash("Campanha removida.");
    void load();
  }

  async function sendEmail(c: Campaign, size: number) {
    if (!window.confirm(`Enviar "${c.headline}" por e-mail para ${size} cliente(s)? Isso só pode ser feito uma vez.`)) return;
    setBusyId(c.id);
    const res = await apiFetch(`/api/crm/campaigns/${c.id}/send`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ siteOrigin: window.location.origin })
    });
    const json = await res.json().catch(() => ({}));
    setBusyId(null);
    if (!res.ok) return setError(json.error || "Falha ao enviar.");
    flash(
      `E-mail enviado para ${json.sent} cliente(s)` +
        (json.failed ? `, ${json.failed} falharam` : "") +
        (json.skipped ? `, ${json.skipped} ficaram de fora (limite de 200)` : "") +
        "."
    );
    void load();
  }

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-gray-400 text-sm">
        <Loader2 className="w-4 h-4 animate-spin" /> Carregando campanhas...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight">Campanhas</h1>
          <p className="text-sm text-gray-400 mt-1">
            Crie uma promoção com cupom, poste no Instagram com a arte pronta e, se quiser, avise os clientes por e-mail.
            Cada agendamento feito pelo link fica marcado aqui.
          </p>
        </div>
        {data && !data.setupRequired && !creating && (
          <button type="button" className={primary} onClick={() => setCreating(true)}>
            <Plus className="w-4 h-4" /> Nova campanha
          </button>
        )}
      </header>

      {error && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-300 flex items-start justify-between gap-3">
          <span>{error}</span>
          <button type="button" aria-label="Fechar aviso" onClick={() => setError(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {data?.setupRequired && (
        <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-5 text-sm">
          {data.error || "Campanhas ainda não ativadas no banco: rode supabase/campaigns.sql no SQL Editor do Supabase."}
        </div>
      )}

      {data && !data.setupRequired && creating && (
        <CampaignForm
          data={data}
          onCancel={() => setCreating(false)}
          onCreated={(c) => {
            setCreating(false);
            setKitFor(c.id);
            flash("Campanha criada. A arte e a legenda já estão prontas abaixo.");
            void load();
          }}
        />
      )}

      {data && !data.setupRequired && data.campaigns.length === 0 && !creating && (
        <section className={`${card} text-center space-y-3`}>
          <Megaphone className="w-10 h-10 text-brass mx-auto" />
          <h2 className="font-display text-xl font-semibold">Nenhuma campanha ainda</h2>
          <ol className="text-sm text-gray-400 space-y-1 max-w-md mx-auto text-left list-decimal list-inside">
            <li>Crie a campanha com um cupom (ex.: VOLTA10) e o período.</li>
            <li>Baixe a arte do Story ou do post e copie a legenda.</li>
            <li>Poste e coloque o link rastreado na bio ou no adesivo de link do Story.</li>
            <li>Acompanhe aqui quantas pessoas abriram, agendaram e quanto rendeu.</li>
          </ol>
          <button type="button" className={primary} onClick={() => setCreating(true)}>
            <Plus className="w-4 h-4" /> Criar primeira campanha
          </button>
        </section>
      )}

      {data && !data.setupRequired && data.campaigns.length > 0 && (
        <div className="space-y-4">
          {data.campaigns.map((c) => {
            const st = statusOf(c, data.today);
            const branch = data.branches.find((b) => b.id === c.branch_id);
            const audienceSize = data.audienceSizes[c.audience] ?? 0;
            const r = c.results;
            return (
              <article key={c.id} className={card}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-display text-xl font-semibold">{c.name}</h2>
                      <span className={`text-xs px-2 py-0.5 rounded-full ${st.tone}`}>{st.label}</span>
                    </div>
                    <p className="text-sm text-gray-400 mt-1">
                      Cupom <strong className="text-bone tracking-wide">{c.code}</strong>
                      {c.discount_pct > 0 ? ` · ${formatPct(Number(c.discount_pct))} off` : " · sem desconto"} ·{" "}
                      {dm(c.starts_on)} a {dm(c.ends_on)} · {branch ? branch.name : "Todas as filiais"}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className={kitFor === c.id ? primary : ghost}
                      onClick={() => setKitFor(kitFor === c.id ? null : c.id)}
                    >
                      <Instagram className="w-4 h-4" /> Kit Instagram
                    </button>
                    {c.audience !== "NENHUM" && !c.email_sent_at && (
                      <button
                        type="button"
                        className={ghost}
                        disabled={busyId === c.id || !c.active || audienceSize === 0}
                        onClick={() => sendEmail(c, audienceSize)}
                        title={audienceSize === 0 ? "Nenhum cliente com e-mail neste público" : undefined}
                      >
                        <Mail className="w-4 h-4" /> Enviar e-mail ({audienceSize})
                      </button>
                    )}
                    <button type="button" className={ghost} disabled={busyId === c.id} onClick={() => toggle(c)}>
                      {c.active ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                      {c.active ? "Pausar" : "Reativar"}
                    </button>
                    <button
                      type="button"
                      className={ghost}
                      aria-label={`Remover ${c.name}`}
                      disabled={busyId === c.id}
                      onClick={() => remove(c)}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <dl className="mt-5 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                  <Stat label="Visitas pelo link" value={String(r.visits)} />
                  <Stat label="Agendamentos" value={String(r.bookings)} />
                  <Stat label="Conversão" value={`${String(r.conversion).replace(".", ",")}%`} />
                  <Stat label="Concluídos" value={String(r.completed)} />
                  <Stat label="Faturamento" value={brl(r.revenue)} highlight />
                  <Stat label="Desconto dado" value={brl(r.discount)} />
                </dl>
                <p className="text-xs text-gray-500 mt-3">
                  Instagram: {r.bySource.instagram.visits} visitas / {r.bySource.instagram.bookings} agend. · E-mail:{" "}
                  {r.bySource.email.visits} / {r.bySource.email.bookings} · Outros links: {r.bySource.link.visits} /{" "}
                  {r.bySource.link.bookings}
                  {c.email_sent_at && ` · E-mail enviado para ${c.email_sent_count} cliente(s) em ${new Date(c.email_sent_at).toLocaleDateString("pt-BR")}`}
                  {!c.email_sent_at && c.audience !== "NENHUM" && ` · Público do e-mail: ${AUDIENCE_LABELS[c.audience].label}`}
                  . Faturamento e desconto contam só atendimentos concluídos.
                </p>

                {kitFor === c.id && <InstagramKit campaign={c} data={data} onCopied={flash} />}
              </article>
            );
          })}
        </div>
      )}

      {toast && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 rounded-xl border border-emerald-500/40 bg-ink-850 px-4 py-3 text-sm text-emerald-300 shadow-lift inline-flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4" /> {toast}
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, highlight }: { label: string; value: string; highlight?: boolean }) {
  return (
    <div className="rounded-xl bg-ink-900 border border-line px-3 py-2.5">
      <dt className="text-[11px] uppercase tracking-wide text-gray-500">{label}</dt>
      <dd className={`text-lg font-semibold ${highlight ? "text-brass" : "text-bone"}`}>{value}</dd>
    </div>
  );
}

function CampaignForm({
  data,
  onCancel,
  onCreated
}: {
  data: Overview;
  onCancel: () => void;
  onCreated: (c: Campaign) => void;
}) {
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [codeTouched, setCodeTouched] = useState(false);
  const [headline, setHeadline] = useState("");
  const [message, setMessage] = useState("");
  const [discount, setDiscount] = useState("10");
  const [startsOn, setStartsOn] = useState(data.today);
  const [endsOn, setEndsOn] = useState(addDays(data.today, 14));
  const [audience, setAudience] = useState<CampaignAudience>("NENHUM");
  const [branchId, setBranchId] = useState<string>(data.canPickAllBranches ? "" : data.branches[0]?.id || "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function onName(v: string) {
    setName(v);
    if (!codeTouched) {
      const pct = Number(discount) > 0 ? String(Math.round(Number(discount))) : "";
      setCode(normalizeCampaignCode(v.split(/\s+/)[0] || "").slice(0, 14) + pct);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const res = await apiFetch("/api/crm/campaigns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          code,
          headline,
          message,
          discount_pct: Number(String(discount).replace(",", ".")) || 0,
          starts_on: startsOn,
          ends_on: endsOn,
          audience,
          branch_id: branchId || null
        })
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Não foi possível criar a campanha.");
        return;
      }
      onCreated(json.campaign as Campaign);
    } catch {
      setError("Erro de conexão.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className={`${card} space-y-5`}>
      <div className="flex items-center justify-between">
        <h2 className="font-display text-xl font-semibold">Nova campanha</h2>
        <button type="button" aria-label="Cancelar" onClick={onCancel} className="text-gray-400 hover:text-bone">
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="grid sm:grid-cols-2 gap-4">
        <label className="space-y-1.5 text-sm">
          <span className="text-gray-300">Nome interno</span>
          <input className={input} value={name} onChange={(e) => onName(e.target.value)} placeholder="Ex.: Volta às aulas" required />
        </label>
        <label className="space-y-1.5 text-sm">
          <span className="text-gray-300">Cupom</span>
          <input
            className={`${input} uppercase tracking-wide`}
            value={code}
            onChange={(e) => {
              setCodeTouched(true);
              setCode(normalizeCampaignCode(e.target.value));
            }}
            placeholder="VOLTA10"
            required
          />
          <span className="text-xs text-gray-500">3 a 20 letras ou números. Vai no link e na arte.</span>
        </label>
        <label className="space-y-1.5 text-sm sm:col-span-2">
          <span className="text-gray-300">Chamada (vai em destaque na arte e no assunto do e-mail)</span>
          <input
            className={input}
            value={headline}
            onChange={(e) => setHeadline(e.target.value)}
            maxLength={90}
            placeholder="Ex.: Corte + barba com desconto nesta quinzena"
            required
          />
        </label>
        <label className="space-y-1.5 text-sm sm:col-span-2">
          <span className="text-gray-300">Texto (legenda e corpo do e-mail) — opcional</span>
          <textarea
            className={`${input} min-h-[90px]`}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            maxLength={600}
            placeholder="Ex.: Garanta seu horário de terça a quinta e saia na régua."
          />
        </label>
        <label className="space-y-1.5 text-sm">
          <span className="text-gray-300">Desconto (%)</span>
          <input
            className={input}
            inputMode="decimal"
            value={discount}
            onChange={(e) => setDiscount(e.target.value.replace(/[^\d,.]/g, ""))}
            placeholder="0 = sem desconto"
          />
          <span className="text-xs text-gray-500">Até 50%. Aplicado sozinho no agendamento online pelo link.</span>
        </label>
        {data.canPickAllBranches ? (
          <label className="space-y-1.5 text-sm">
            <span className="text-gray-300">Filial</span>
            <select className={input} value={branchId} onChange={(e) => setBranchId(e.target.value)}>
              <option value="">Todas as filiais</option>
              {data.branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <div className="text-sm space-y-1.5">
            <span className="text-gray-300">Filial</span>
            <p className="text-bone">{data.branches[0]?.name || "Sua filial"}</p>
          </div>
        )}
        <label className="space-y-1.5 text-sm">
          <span className="text-gray-300">Começa em</span>
          <input type="date" className={input} value={startsOn} onChange={(e) => setStartsOn(e.target.value)} required />
        </label>
        <label className="space-y-1.5 text-sm">
          <span className="text-gray-300">Termina em</span>
          <input type="date" className={input} value={endsOn} min={startsOn} onChange={(e) => setEndsOn(e.target.value)} required />
          <span className="text-xs text-gray-500">O cupom vale para horários marcados até esta data.</span>
        </label>
      </div>

      <fieldset className="space-y-2">
        <legend className="text-sm text-gray-300 mb-1">Avisar clientes por e-mail?</legend>
        <div className="grid sm:grid-cols-3 gap-2">
          {CAMPAIGN_AUDIENCES.map((a) => (
            <label
              key={a}
              className={`rounded-xl border px-3 py-2.5 text-sm cursor-pointer transition ${
                audience === a ? "border-brass bg-brass/10" : "border-line hover:border-gray-500"
              }`}
            >
              <input type="radio" name="audience" className="sr-only" checked={audience === a} onChange={() => setAudience(a)} />
              <span className="font-medium text-bone">
                {AUDIENCE_LABELS[a].label}
                {a !== "NENHUM" && <span className="text-gray-400 font-normal"> · {data.audienceSizes[a] ?? 0}</span>}
              </span>
              <span className="block text-xs text-gray-500 mt-0.5">{AUDIENCE_LABELS[a].hint}</span>
            </label>
          ))}
        </div>
        <p className="text-xs text-gray-500">
          O envio é feito depois, pelo botão &quot;Enviar e-mail&quot; da campanha. Quem pediu para sair da lista não recebe.
        </p>
      </fieldset>

      {error && <p className="text-sm text-red-400">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" className={ghost} onClick={onCancel}>
          Cancelar
        </button>
        <button type="submit" className={primary} disabled={saving}>
          {saving && <Loader2 className="w-4 h-4 animate-spin" />} Criar campanha
        </button>
      </div>
    </form>
  );
}

function InstagramKit({
  campaign,
  data,
  onCopied
}: {
  campaign: Campaign;
  data: Overview;
  onCopied: (msg: string) => void;
}) {
  const storyRef = useRef<HTMLCanvasElement>(null);
  const postRef = useRef<HTMLCanvasElement>(null);
  const branch = data.branches.find((b) => b.id === campaign.branch_id);
  const shopName = branch?.name || data.shopName;
  const origin = typeof window !== "undefined" ? window.location.origin : "";

  const links = useMemo(
    () => ({
      instagram: campaignLink({ origin, branchSlug: branch?.slug, code: campaign.code, source: "instagram" }),
      link: campaignLink({ origin, branchSlug: branch?.slug, code: campaign.code, source: "link" })
    }),
    [origin, branch?.slug, campaign.code]
  );

  const caption = useMemo(
    () =>
      instagramCaption({
        shopName: data.shopName,
        headline: campaign.headline,
        message: campaign.message,
        code: campaign.code,
        discountPct: Number(campaign.discount_pct),
        endsOn: campaign.ends_on
      }),
    [data.shopName, campaign]
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const logo = data.logoUrl ? await loadArtImage(data.logoUrl) : null;
      await document.fonts?.ready;
      if (cancelled) return;
      const art = {
        shopName,
        headline: campaign.headline,
        code: campaign.code,
        discountPct: Number(campaign.discount_pct),
        endsOn: campaign.ends_on,
        accent: data.accentColor || "#eabc81",
        background: data.secondaryColor || "#391f2a",
        logo,
        footer: "Agende pelo link da bio"
      };
      if (storyRef.current) drawCampaignArt(storyRef.current, "story", art);
      if (postRef.current) drawCampaignArt(postRef.current, "post", art);
    })();
    return () => {
      cancelled = true;
    };
  }, [campaign, data.logoUrl, data.accentColor, data.secondaryColor, shopName]);

  async function copy(text: string, what: string) {
    try {
      await navigator.clipboard.writeText(text);
      onCopied(`${what} copiado.`);
    } catch {
      window.prompt("Copie o texto:", text);
    }
  }

  function download(format: ArtFormat) {
    const canvas = format === "story" ? storyRef.current : postRef.current;
    if (!canvas) return;
    try {
      const a = document.createElement("a");
      a.href = canvas.toDataURL("image/png");
      a.download = `campanha-${campaign.code.toLowerCase()}-${format}.png`;
      a.click();
    } catch {
      onCopied("Não foi possível exportar a imagem (logo sem permissão). Tire um print da prévia.");
    }
  }

  return (
    <div className="mt-6 pt-6 border-t border-line grid lg:grid-cols-[auto_1fr] gap-6">
      <div className="flex gap-4 justify-center">
        {(["story", "post"] as ArtFormat[]).map((f) => (
          <figure key={f} className="space-y-2 text-center">
            <canvas
              ref={f === "story" ? storyRef : postRef}
              width={ART_SIZES[f].width}
              height={ART_SIZES[f].height}
              aria-label={`Prévia da arte: ${ART_SIZES[f].label}`}
              className="rounded-lg border border-line bg-ink-900"
              style={{ width: f === "story" ? 160 : 200, aspectRatio: `${ART_SIZES[f].width} / ${ART_SIZES[f].height}` }}
            />
            <figcaption>
              <button type="button" className={ghost} onClick={() => download(f)}>
                <Download className="w-4 h-4" /> {f === "story" ? "Story" : "Post"}
              </button>
            </figcaption>
          </figure>
        ))}
      </div>

      <div className="space-y-4 min-w-0">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm text-gray-300">Legenda</span>
            <button type="button" className={ghost} onClick={() => copy(caption, "Legenda")}>
              <Copy className="w-4 h-4" /> Copiar legenda
            </button>
          </div>
          <textarea readOnly value={caption} className={`${input} min-h-[170px] font-mono text-xs`} />
        </div>

        <LinkRow
          label="Link para a bio e o adesivo de link do Story"
          hint="Conta como origem Instagram nos resultados."
          url={links.instagram}
          onCopy={() => copy(links.instagram, "Link do Instagram")}
        />
        <LinkRow
          label="Link genérico (outros lugares)"
          hint="Para Google, cartaz com QR code, indicação..."
          url={links.link}
          onCopy={() => copy(links.link, "Link")}
        />
        <p className="text-xs text-gray-500">
          Como postar: baixe a arte, poste no Instagram com a legenda e, no Story, use o adesivo &quot;Link&quot; com o
          primeiro link. Quem agendar por ele já recebe o desconto automaticamente.
        </p>
      </div>
    </div>
  );
}

function LinkRow({ label, hint, url, onCopy }: { label: string; hint: string; url: string; onCopy: () => void }) {
  return (
    <div className="space-y-1.5">
      <span className="text-sm text-gray-300">{label}</span>
      <div className="flex gap-2">
        <input readOnly value={url} className={`${input} font-mono text-xs`} onFocus={(e) => e.currentTarget.select()} />
        <button type="button" className={ghost} onClick={onCopy} aria-label={`Copiar: ${label}`}>
          <Copy className="w-4 h-4" />
        </button>
      </div>
      <span className="text-xs text-gray-500">{hint}</span>
    </div>
  );
}
