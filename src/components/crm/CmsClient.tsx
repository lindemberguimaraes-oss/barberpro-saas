"use client";

import { apiFetch } from "@/lib/api-client";
import { THEME_LABELS } from "@/lib/themes";
import React, { useState } from "react";
import Link from "next/link";
import { Building2, CheckCircle2, ExternalLink, Mail, Pencil, Plus, Save, Send, Trash2, X } from "lucide-react";
import ImageUploader from "@/components/crm/ImageUploader";
import type {
  BarbershopSettings,
  Branch,
  EmailConfigPublicView,
  ProductItem,
  ServiceItem,
  ThemePreset,
  UserRole
} from "@/types/database";

interface CmsClientProps {
  initialSettingsList: BarbershopSettings[];
  initialBranches: Branch[];
  initialServices: ServiceItem[];
  initialProducts: ProductItem[];
  initialEmailConfig: EmailConfigPublicView;
  currentUserRole: UserRole;
  currentUserBranchId?: string | null;
}

export default function CmsClient({
  initialSettingsList,
  initialBranches,
  initialServices,
  initialProducts,
  initialEmailConfig,
  currentUserRole,
  currentUserBranchId = null
}: CmsClientProps) {
  const isMasterUser = currentUserRole === "MASTER";
  const initialTargetBranchId = isMasterUser ? null : currentUserBranchId;

  const globalDefault =
    initialSettingsList.find((s) => !s.branch_id) || initialSettingsList[0];

  function resolveSettingsForBranch(
    list: BarbershopSettings[],
    branchId: string | null
  ): BarbershopSettings {
    const base = list.find((s) => !s.branch_id) || list[0] || globalDefault;
    if (!branchId) return base;
    const custom = list.find((s) => s.branch_id === branchId);
    if (custom) return custom;
    const branchObj = initialBranches.find((b) => b.id === branchId);
    return {
      ...base,
      branch_id: branchId,
      name: branchObj?.name || base.name,
      address: branchObj?.address || base.address,
      phone: branchObj?.phone || base.phone,
      opening_hours: branchObj?.opening_hours || base.opening_hours,
      cnpj: branchObj?.cnpj || base.cnpj
    };
  }

  const [settingsList, setSettingsList] = useState<BarbershopSettings[]>(initialSettingsList);
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(initialTargetBranchId);
  const [settings, setSettings] = useState<BarbershopSettings>(() =>
    resolveSettingsForBranch(initialSettingsList, initialTargetBranchId)
  );
  const [services, setServices] = useState<ServiceItem[]>(initialServices);
  const [products, setProducts] = useState<ProductItem[]>(initialProducts);
  const [savingSettings, setSavingSettings] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [emailConfig, setEmailConfig] = useState<EmailConfigPublicView>(initialEmailConfig);
  const [smtpPassInput, setSmtpPassInput] = useState("");
  const [testEmailTarget, setTestEmailTarget] = useState(initialEmailConfig.smtp_user || "");
  const [savingEmail, setSavingEmail] = useState(false);
  const [testingEmail, setTestingEmail] = useState(false);

  const [serviceModal, setServiceModal] = useState<Partial<ServiceItem> | null>(null);
  const [productModal, setProductModal] = useState<Partial<ProductItem> | null>(null);

  function handleSelectBranchScope(branchId: string | null) {
    setSelectedBranchId(branchId);
    setSettings(resolveSettingsForBranch(settingsList, branchId));
  }

  const activeBranchObj = selectedBranchId
    ? initialBranches.find((b) => b.id === selectedBranchId) || null
    : null;
  const isUsingInheritedBranchSite = Boolean(
    selectedBranchId && !settingsList.some((s) => s.branch_id === selectedBranchId)
  );

  const visibleServices = selectedBranchId
    ? services.filter((s) => !s.branch_id || s.branch_id === selectedBranchId)
    : services;

  function notify(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  }

  async function saveEmailConfig(e: React.FormEvent) {
    e.preventDefault();
    setSavingEmail(true);
    try {
      const res = await apiFetch("/api/admin/email-config", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sender_name: emailConfig.sender_name,
          smtp_user: emailConfig.smtp_user,
          smtp_pass: smtpPassInput || undefined,
          smtp_host: emailConfig.smtp_host || "smtp.gmail.com",
          smtp_port: Number(emailConfig.smtp_port || 465)
        })
      });
      const json = await res.json();
      if (!res.ok) {
        notify(json.error || "Erro ao salvar configuração de e-mail.");
        return;
      }
      setEmailConfig(json.emailConfig);
      setSmtpPassInput("");
      if (!testEmailTarget) setTestEmailTarget(json.emailConfig.smtp_user);
      notify("E-mail remetente salvo!");
    } finally {
      setSavingEmail(false);
    }
  }

  async function handleSendTestEmail() {
    if (!testEmailTarget) {
      notify("Digite um e-mail de destino para testar.");
      return;
    }
    setTestingEmail(true);
    try {
      const res = await apiFetch("/api/admin/email-config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ toEmail: testEmailTarget })
      });
      const json = await res.json();
      if (!res.ok) {
        notify(json.error || "Falha ao enviar e-mail de teste.");
        return;
      }
      notify(`E-mail de teste enviado para ${testEmailTarget}!`);
    } finally {
      setTestingEmail(false);
    }
  }

  async function saveSettings(e: React.FormEvent) {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const res = await apiFetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          branch_id: selectedBranchId,
          name: settings.name,
          slogan: settings.slogan,
          address: settings.address,
          phone: settings.phone,
          whatsapp: settings.whatsapp || "",
          whatsapp_enabled: settings.whatsapp_enabled === true,
          instagram: settings.instagram || "",
          opening_hours: settings.opening_hours,
          cnpj: settings.cnpj || "",
          highlight_enabled: settings.highlight_enabled ?? true,
          highlight_title: settings.highlight_title || "",
          highlight_description: settings.highlight_description || "",
          highlight_cta_text: settings.highlight_cta_text || "Agendar Horário",
          theme_preset: settings.theme_preset,
          primary_color: settings.primary_color,
          secondary_color: settings.secondary_color,
          logo_url: settings.logo_url || null,
          hero_banner_url: settings.hero_banner_url || null
        })
      });
      const json = await res.json();
      if (res.ok && json.settings) {
        const saved = json.settings as BarbershopSettings;
        setSettings(saved);
        setSettingsList((prev) => {
          const exists = prev.some((s) =>
            saved.branch_id ? s.branch_id === saved.branch_id : !s.branch_id
          );
          if (exists) {
            return prev.map((s) =>
              (saved.branch_id ? s.branch_id === saved.branch_id : !s.branch_id) ? saved : s
            );
          }
          return [...prev, saved];
        });
        notify(
          activeBranchObj
            ? `Site exclusivo de "${activeBranchObj.name}" salvo!`
            : "Layout e dados globais salvos!"
        );
      }
    } finally {
      setSavingSettings(false);
    }
  }

  async function saveService(e: React.FormEvent) {
    e.preventDefault();
    if (!serviceModal) return;
    const isEdit = Boolean(serviceModal.id);
    const res = await apiFetch(
      isEdit ? `/api/admin/services/${serviceModal.id}` : "/api/admin/services",
      {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          branch_id: serviceModal.branch_id ?? null,
          name: serviceModal.name,
          description: serviceModal.description || "",
          price: Number(serviceModal.price || 0),
          duration_minutes: Number(serviceModal.duration_minutes || 45),
          image_url: serviceModal.image_url || null,
          active: serviceModal.active ?? true
        })
      }
    );
    const json = await res.json();
    if (res.ok && json.service) {
      setServices((prev) =>
        isEdit
          ? prev.map((s) => (s.id === json.service.id ? json.service : s))
          : [...prev, json.service]
      );
      setServiceModal(null);
      notify("Serviço salvo!");
    }
  }

  async function deleteService(id: string) {
    if (!confirm("Remover este serviço?")) return;
    const res = await apiFetch(`/api/admin/services/${id}`, { method: "DELETE" });
    if (res.ok) {
      setServices((prev) => prev.filter((s) => s.id !== id));
      notify("Serviço removido.");
    }
  }

  async function saveProduct(e: React.FormEvent) {
    e.preventDefault();
    if (!productModal) return;
    const isEdit = Boolean(productModal.id);
    const res = await apiFetch(
      isEdit ? `/api/admin/products/${productModal.id}` : "/api/admin/products",
      {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: productModal.name,
          category: productModal.category || "Geral",
          description: productModal.description || "",
          price: Number(productModal.price || 0),
          stock_qty: Number(productModal.stock_qty || 0),
          min_stock_alert: Number(productModal.min_stock_alert || 3),
          image_url: productModal.image_url || null,
          active: productModal.active ?? true
        })
      }
    );
    const json = await res.json();
    if (res.ok && json.product) {
      setProducts((prev) =>
        isEdit
          ? prev.map((p) => (p.id === json.product.id ? json.product : p))
          : [...prev, json.product]
      );
      setProductModal(null);
      notify("Produto salvo!");
    }
  }

  async function deleteProduct(id: string) {
    if (!confirm("Remover este produto?")) return;
    const res = await apiFetch(`/api/admin/products/${id}`, { method: "DELETE" });
    if (res.ok) {
      setProducts((prev) => prev.filter((p) => p.id !== id));
      notify("Produto removido.");
    }
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-brass">
            Editor White-Label & Catálogo por Filial
          </h1>
          <p className="text-sm text-gray-400">
            Personalize o visual, marca, imagens e catálogo de serviços globalmente ou para cada filial separadamente.
          </p>
        </div>
        {activeBranchObj?.slug && (
          <Link
            href={`/u/${activeBranchObj.slug}`}
            target="_blank"
            className="px-3.5 py-2 rounded-xl bg-brass/15 border border-brass/40 text-brass text-xs font-bold inline-flex items-center gap-1.5 hover:bg-brass/25 transition"
          >
            <ExternalLink className="w-3.5 h-3.5" /> Abrir /u/{activeBranchObj.slug}
          </Link>
        )}
      </div>

      {/* Seletor de Filial para Editor de Site & Serviços */}
      {initialBranches.length > 0 && (
        <div className="rounded-2xl border border-line bg-ink-800 p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-brass flex items-center gap-1.5 uppercase tracking-wider">
              <Building2 className="w-4 h-4" />
              {isMasterUser ? "Selecione a Filial que deseja editar:" : "Unidade vinculada ao seu acesso:"}
            </span>
            {isUsingInheritedBranchSite && (
              <span className="text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/30 px-2.5 py-0.5 rounded-full">
                Usando visual padrão global — salve para personalizar esta filial
              </span>
            )}
          </div>

          {isMasterUser ? (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handleSelectBranchScope(null)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
                  selectedBranchId === null
                    ? "bg-brass text-ink-950 border-brass"
                    : "bg-ink-900 text-gray-300 border-line hover:border-brass/50"
                }`}
              >
                Padrão Global (Site Principal /)
              </button>
              {initialBranches.map((br) => (
                <button
                  key={br.id}
                  type="button"
                  onClick={() => handleSelectBranchScope(br.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition inline-flex items-center gap-1.5 ${
                    selectedBranchId === br.id
                      ? "bg-brass text-ink-950 border-brass"
                      : "bg-ink-900 text-gray-300 border-line hover:border-brass/50"
                  }`}
                >
                  <Building2 className="w-3.5 h-3.5" />
                  {br.name}
                </button>
              ))}
            </div>
          ) : (
            <div className="text-sm font-bold text-white flex items-center gap-2">
              <Building2 className="w-4 h-4 text-brass" />
              {activeBranchObj?.name || "Unidade Padrão"}
            </div>
          )}
        </div>
      )}

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 bg-emerald-600 text-white px-4 py-3 rounded-xl shadow-2xl text-xs font-bold">
          {toast}
        </div>
      )}

      {/* 1. Configurações de Layout & Marca */}
      <form
        onSubmit={saveSettings}
        className="rounded-2xl border border-line bg-ink-800 p-6 space-y-4"
      >
        <h2 className="font-display text-lg font-bold text-brass border-b border-line pb-2">
          1. Identidade Visual & Layout do Site
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
          <div>
            <label className="block text-gray-400 font-semibold mb-1">Nome da Barbearia *</label>
            <input
              required
              value={settings.name}
              onChange={(e) => setSettings({ ...settings, name: e.target.value })}
              className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-white"
            />
          </div>
          <div>
            <label className="block text-gray-400 font-semibold mb-1">Slogan</label>
            <input
              value={settings.slogan}
              onChange={(e) => setSettings({ ...settings, slogan: e.target.value })}
              className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-white"
            />
          </div>
          <div>
            <label className="block text-gray-400 font-semibold mb-1">Tema / Layout</label>
            <select
              value={settings.theme_preset}
              onChange={(e) =>
                setSettings({ ...settings, theme_preset: e.target.value as ThemePreset })
              }
              className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-white"
            >
              {(Object.keys(THEME_LABELS) as ThemePreset[]).map((key) => (
                <option key={key} value={key}>
                  {THEME_LABELS[key]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-gray-400 font-semibold mb-1">CNPJ (exibido no Recibo por E-mail)</label>
            <input
              value={settings.cnpj || ""}
              onChange={(e) => setSettings({ ...settings, cnpj: e.target.value })}
              placeholder="00.000.000/0001-00"
              className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-white"
            />
          </div>
          <div>
            <label className="block text-gray-400 font-semibold mb-1">Endereço</label>
            <input
              value={settings.address}
              onChange={(e) => setSettings({ ...settings, address: e.target.value })}
              className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-white"
            />
          </div>
          <div>
            <label className="block text-gray-400 font-semibold mb-1">Telefone Exibido</label>
            <input
              value={settings.phone}
              onChange={(e) => setSettings({ ...settings, phone: e.target.value })}
              className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-white"
            />
          </div>
          <div>
            <label className="block text-gray-400 font-semibold mb-1">WhatsApp da barbearia</label>
            <input
              value={settings.whatsapp || ""}
              onChange={(e) => setSettings({ ...settings, whatsapp: e.target.value })}
              placeholder="(85) 99999-9999"
              className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-white"
            />
            <label className="mt-2 flex items-start gap-2 text-gray-300 cursor-pointer">
              <input
                type="checkbox"
                className="mt-1"
                checked={settings.whatsapp_enabled === true}
                onChange={(e) => setSettings({ ...settings, whatsapp_enabled: e.target.checked })}
              />
              <span>
                Mostrar botões de WhatsApp no site
                <span className="block text-xs text-gray-500">
                  Desligado: o site não oferece contato por WhatsApp (o número fica guardado para quando quiser ligar).
                </span>
              </span>
            </label>
          </div>
          <div>
            <label className="block text-gray-400 font-semibold mb-1">Instagram</label>
            <input
              value={settings.instagram}
              onChange={(e) => setSettings({ ...settings, instagram: e.target.value })}
              className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-white"
            />
          </div>
          <div>
            <label className="block text-gray-400 font-semibold mb-1">Horário de Funcionamento</label>
            <input
              value={settings.opening_hours}
              onChange={(e) => setSettings({ ...settings, opening_hours: e.target.value })}
              className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-white"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-gray-400 font-semibold mb-1">Cor Primária</label>
              <input
                type="color"
                value={settings.primary_color}
                onChange={(e) => setSettings({ ...settings, primary_color: e.target.value })}
                className="w-full h-9 rounded-xl bg-ink-900 border border-line cursor-pointer"
              />
            </div>
            <div>
              <label className="block text-gray-400 font-semibold mb-1">Cor Secundária</label>
              <input
                type="color"
                value={settings.secondary_color}
                onChange={(e) => setSettings({ ...settings, secondary_color: e.target.value })}
                className="w-full h-9 rounded-xl bg-ink-900 border border-line cursor-pointer"
              />
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-line bg-ink-850 p-4 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-bold text-brass uppercase">Faixa de Destaque Invertida (Site Público)</span>
            <label className="flex items-center gap-2 text-gray-300">
              <input
                type="checkbox"
                checked={settings.highlight_enabled ?? true}
                onChange={(e) => setSettings({ ...settings, highlight_enabled: e.target.checked })}
              />
              Exibir faixa
            </label>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-gray-400 mb-1">Título do Destaque</label>
              <input
                value={settings.highlight_title || ""}
                onChange={(e) => setSettings({ ...settings, highlight_title: e.target.value })}
                className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-white"
              />
            </div>
            <div>
              <label className="block text-gray-400 mb-1">Descrição</label>
              <input
                value={settings.highlight_description || ""}
                onChange={(e) => setSettings({ ...settings, highlight_description: e.target.value })}
                className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-white"
              />
            </div>
            <div>
              <label className="block text-gray-400 mb-1">Texto do Botão</label>
              <input
                value={settings.highlight_cta_text || ""}
                onChange={(e) => setSettings({ ...settings, highlight_cta_text: e.target.value })}
                className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-white"
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <ImageUploader
            label="Logo da Barbearia"
            value={settings.logo_url || ""}
            onChange={(url) => setSettings({ ...settings, logo_url: url })}
            folder="branding"
            recommendedResolution="512 × 512 px (1:1 Quadrada)"
            hint="PNG ou WebP • Centralize o símbolo no recorte circular"
            minWidth={256}
            minHeight={256}
          />
          <ImageUploader
            label="Banner Hero (Capa)"
            value={settings.hero_banner_url || ""}
            onChange={(url) => setSettings({ ...settings, hero_banner_url: url })}
            folder="branding"
            recommendedResolution="1920 × 650 px (Paisagem ~3:1)"
            hint="JPG ou WebP até 350 KB • Use foto horizontal"
            minWidth={1200}
            minHeight={450}
          />
        </div>

        <button
          type="submit"
          disabled={savingSettings}
          className="px-5 py-2.5 rounded-xl bg-brass text-ink-950 font-bold text-xs uppercase flex items-center gap-2"
        >
          <Save className="w-4 h-4" />
          {savingSettings ? "Salvando..." : "Salvar Layout e Marca"}
        </button>
      </form>

      {/* 1B. Cadastro Simplificado de E-mail Remetente */}
      <form
        onSubmit={saveEmailConfig}
        className="rounded-2xl border border-line bg-ink-800 p-6 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2">
          <h2 className="font-display text-lg font-bold text-brass flex items-center gap-2">
            <Mail className="w-5 h-5" /> E-mail Remetente da Barbearia (Confirmações & Recibos)
          </h2>
          {emailConfig.has_password && (
            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 inline-flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" /> Senha configurada
            </span>
          )}
        </div>

        <p className="text-xs text-gray-400">
          Informe o Gmail que enviará os e-mails aos clientes. Para gerar a senha de 16 letras gratuitamente, acesse{" "}
          <a
            href="https://myaccount.google.com/apppasswords"
            target="_blank"
            rel="noreferrer"
            className="text-brass underline font-semibold"
          >
            myaccount.google.com/apppasswords
          </a>
          .
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
          <div>
            <label className="block text-gray-400 font-semibold mb-1">Nome no Remetente *</label>
            <input
              required
              value={emailConfig.sender_name}
              onChange={(e) => setEmailConfig({ ...emailConfig, sender_name: e.target.value })}
              placeholder="Ex: Barbearia Studio"
              className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-white"
            />
          </div>
          <div>
            <label className="block text-gray-400 font-semibold mb-1">Gmail Remetente *</label>
            <input
              type="email"
              required
              value={emailConfig.smtp_user}
              onChange={(e) => setEmailConfig({ ...emailConfig, smtp_user: e.target.value })}
              placeholder="suabarbearia@gmail.com"
              className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-white"
            />
          </div>
          <div>
            <label className="block text-gray-400 font-semibold mb-1">
              Senha de App (16 letras) {emailConfig.has_password ? "(opcional manter atual)" : "*"}
            </label>
            <input
              type="password"
              value={smtpPassInput}
              onChange={(e) => setSmtpPassInput(e.target.value)}
              placeholder={emailConfig.has_password ? "•••• •••• •••• •••• (mantida)" : "xxxx xxxx xxxx xxxx"}
              className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-white"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <button
            type="submit"
            disabled={savingEmail}
            className="px-5 py-2.5 rounded-xl bg-brass text-ink-950 font-bold text-xs uppercase flex items-center gap-2"
          >
            <Save className="w-4 h-4" />
            {savingEmail ? "Salvando..." : "Salvar E-mail"}
          </button>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <input
              type="email"
              value={testEmailTarget}
              onChange={(e) => setTestEmailTarget(e.target.value)}
              placeholder="E-mail p/ testar envio"
              className="rounded-xl bg-ink-900 border border-line px-3 py-2 text-white w-full sm:w-56 min-w-0"
            />
            <button
              type="button"
              disabled={testingEmail}
              onClick={handleSendTestEmail}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center gap-1.5"
            >
              <Send className="w-3.5 h-3.5" /> {testingEmail ? "Enviando..." : "Testar Envio"}
            </button>
          </div>
        </div>
      </form>

      {/* 2. Serviços */}
      <div className="rounded-2xl border border-line bg-ink-800 p-6 space-y-4">
        <div className="flex flex-wrap justify-between items-center gap-2 border-b border-line pb-2">
          <div>
            <h2 className="font-display text-lg font-bold text-brass">
              2. Serviços & Preços {activeBranchObj ? `(${activeBranchObj.name})` : "(Todas as Filiais)"}
            </h2>
            <p className="text-[11px] text-gray-400">
              Cadastre serviços exclusivos da filial selecionada ou globais disponíveis em toda a rede.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              setServiceModal({
                branch_id: selectedBranchId,
                name: "",
                price: 45,
                duration_minutes: 45,
                description: "",
                image_url: "",
                active: true
              })
            }
            className="px-3 py-1.5 rounded-xl bg-brass text-ink-950 font-bold text-xs flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" /> Novo Serviço
          </button>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {visibleServices.map((sv) => {
            const svBranch = sv.branch_id
              ? initialBranches.find((b) => b.id === sv.branch_id)
              : null;
            const canEditSv =
              isMasterUser || !currentUserBranchId || sv.branch_id === currentUserBranchId;

            return (
              <div
                key={sv.id}
                className="p-3 rounded-xl bg-ink-850 border border-line flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  {sv.image_url && (
                    <img src={sv.image_url} alt={sv.name} className="w-12 h-12 rounded-lg object-cover" />
                  )}
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-bold text-sm truncate">{sv.name}</span>
                      <span
                        className={`text-[9px] font-bold px-1.5 py-0.5 rounded ${
                          svBranch
                            ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                            : "bg-sky-500/15 text-sky-300 border border-sky-500/30"
                        }`}
                      >
                        {svBranch ? svBranch.name : "Global (Todas)"}
                      </span>
                    </div>
                    <div className="text-xs text-brass">
                      R$ {Number(sv.price).toFixed(2)} • {sv.duration_minutes} min
                    </div>
                  </div>
                </div>
                {canEditSv && (
                  <div className="flex gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setServiceModal(sv)}
                      className="p-1.5 rounded-lg bg-ink-800 border border-line"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteService(sv.id)}
                      className="p-1.5 rounded-lg bg-red-500/15 text-red-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* 3. Produtos */}
      <div className="rounded-2xl border border-line bg-ink-800 p-6 space-y-4">
        <div className="flex justify-between items-center border-b border-line pb-2">
          <h2 className="font-display text-lg font-bold text-brass">
            3. Produtos (Imagens, Preços & Estoque)
          </h2>
          <button
            type="button"
            onClick={() =>
              setProductModal({
                name: "",
                category: "Cabelo",
                price: 40,
                stock_qty: 10,
                min_stock_alert: 3,
                description: "",
                image_url: "",
                active: true
              })
            }
            className="px-3 py-1.5 rounded-xl bg-brass text-ink-950 font-bold text-xs flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" /> Novo Produto
          </button>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {products.map((p) => (
            <div
              key={p.id}
              className="p-3 rounded-xl bg-ink-850 border border-line flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                {p.image_url && (
                  <img src={p.image_url} alt={p.name} className="w-12 h-12 rounded-lg object-cover" />
                )}
                <div className="min-w-0">
                  <div className="font-bold text-sm truncate">{p.name}</div>
                  <div className="text-xs text-brass">
                    R$ {Number(p.price).toFixed(2)} • Estoque: {p.stock_qty}
                  </div>
                </div>
              </div>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => setProductModal(p)}
                  className="p-1.5 rounded-lg bg-ink-800 border border-line"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => deleteProduct(p.id)}
                  className="p-1.5 rounded-lg bg-red-500/15 text-red-400"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Modal Serviço */}
      {serviceModal && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="bg-ink-800 border border-line rounded-2xl max-w-md w-full p-6">
            <div className="flex justify-between items-center mb-4">
              <h3 className="font-display text-lg font-bold text-brass">
                {serviceModal.id ? "Editar Serviço" : "Novo Serviço"}
              </h3>
              <button type="button" onClick={() => setServiceModal(null)}>
                <X className="w-5 h-5 text-gray-400" />
              </button>
            </div>
            <form onSubmit={saveService} className="space-y-3 text-xs">
              <div>
                <label className="block text-gray-400 mb-1">Nome *</label>
                <input
                  required
                  value={serviceModal.name || ""}
                  onChange={(e) => setServiceModal({ ...serviceModal, name: e.target.value })}
                  className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-white"
                />
              </div>
              {initialBranches.length > 0 && (
                <div>
                  <label className="block text-gray-400 mb-1">Filial do Serviço</label>
                  <select
                    value={serviceModal.branch_id || ""}
                    disabled={!isMasterUser}
                    onChange={(e) =>
                      setServiceModal({
                        ...serviceModal,
                        branch_id: e.target.value || null
                      })
                    }
                    className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-white disabled:opacity-60"
                  >
                    {isMasterUser && <option value="">Global (Todas as filiais)</option>}
                    {initialBranches.map((br) => (
                      <option key={br.id} value={br.id}>
                        {br.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-gray-400 mb-1">Preço (R$) *</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={serviceModal.price ?? 0}
                    onChange={(e) => setServiceModal({ ...serviceModal, price: Number(e.target.value) })}
                    className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-gray-400 mb-1">Duração (min) *</label>
                  <input
                    type="number"
                    required
                    value={serviceModal.duration_minutes ?? 45}
                    onChange={(e) =>
                      setServiceModal({ ...serviceModal, duration_minutes: Number(e.target.value) })
                    }
                    className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-white"
                  />
                </div>
              </div>
              <div>
                <label className="block text-gray-400 mb-1">Descrição</label>
                <input
                  value={serviceModal.description || ""}
                  onChange={(e) => setServiceModal({ ...serviceModal, description: e.target.value })}
                  className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-white"
                />
              </div>
              <ImageUploader
                label="Imagem do Serviço"
                value={serviceModal.image_url || ""}
                onChange={(url) => setServiceModal({ ...serviceModal, image_url: url })}
                folder="services"
                recommendedResolution="800 × 450 px (16:9 Paisagem)"
                hint="JPG ou WebP até 200 KB • Foto horizontal"
                minWidth={600}
                minHeight={350}
              />
              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setServiceModal(null)}
                  className="px-4 py-2 rounded-xl bg-ink-900 border border-line"
                >
                  Cancelar
                </button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-brass text-ink-950 font-bold">
                  Salvar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Produto */}
      {productModal && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="bg-ink-800 border border-line rounded-2xl max-w-md w-full p-6">
            <div className="flex justify-between items-center mb-4">
              <h3 className="font-display text-lg font-bold text-brass">
                {productModal.id ? "Editar Produto" : "Novo Produto"}
              </h3>
              <button type="button" onClick={() => setProductModal(null)}>
                <X className="w-5 h-5 text-gray-400" />
              </button>
            </div>
            <form onSubmit={saveProduct} className="space-y-3 text-xs">
              <div>
                <label className="block text-gray-400 mb-1">Nome *</label>
                <input
                  required
                  value={productModal.name || ""}
                  onChange={(e) => setProductModal({ ...productModal, name: e.target.value })}
                  className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-white"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-gray-400 mb-1">Categoria</label>
                  <input
                    value={productModal.category || ""}
                    onChange={(e) => setProductModal({ ...productModal, category: e.target.value })}
                    className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-gray-400 mb-1">Preço (R$) *</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={productModal.price ?? 0}
                    onChange={(e) => setProductModal({ ...productModal, price: Number(e.target.value) })}
                    className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-gray-400 mb-1">Estoque *</label>
                  <input
                    type="number"
                    required
                    value={productModal.stock_qty ?? 0}
                    onChange={(e) =>
                      setProductModal({ ...productModal, stock_qty: Number(e.target.value) })
                    }
                    className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-white"
                  />
                </div>
              </div>
              <div>
                <label className="block text-gray-400 mb-1">Descrição</label>
                <input
                  value={productModal.description || ""}
                  onChange={(e) => setProductModal({ ...productModal, description: e.target.value })}
                  className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-white"
                />
              </div>
              <ImageUploader
                label="Imagem do Produto"
                value={productModal.image_url || ""}
                onChange={(url) => setProductModal({ ...productModal, image_url: url })}
                folder="products"
                recommendedResolution="800 × 500 px (4:3 ou 16:10)"
                hint="JPG ou WebP até 200 KB • Deixe margem ao redor do item"
                minWidth={600}
                minHeight={400}
              />
              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setProductModal(null)}
                  className="px-4 py-2 rounded-xl bg-ink-900 border border-line"
                >
                  Cancelar
                </button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-brass text-ink-950 font-bold">
                  Salvar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
