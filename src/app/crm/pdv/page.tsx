"use client";

import { apiFetch } from "@/lib/api-client";
import React, { useCallback, useEffect, useState } from "react";
import { ShoppingCart, X } from "lucide-react";
import type { Customer, PaymentMethod, ProductItem, ProductSale } from "@/types/database";

export default function PdvPage() {
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [sales, setSales] = useState<ProductSale[]>([]);
  const [saleModalProduct, setSaleModalProduct] = useState<ProductItem | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [customerId, setCustomerId] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("PIX");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    const [pRes, cRes, sRes] = await Promise.all([
      apiFetch("/api/admin/products"),
      apiFetch("/api/crm/customers"),
      apiFetch("/api/crm/sales")
    ]);
    const [pJson, cJson, sJson] = await Promise.all([pRes.json(), cRes.json(), sRes.json()]);
    setProducts((pJson.products || []).filter((p: ProductItem) => p.active));
    setCustomers(cJson.customers || []);
    setSales(sJson.sales || []);
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function submitSale(e: React.FormEvent) {
    e.preventDefault();
    if (!saleModalProduct) return;
    setErrorMsg(null);
    setSaving(true);
    try {
      const res = await apiFetch("/api/crm/sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: saleModalProduct.id,
          customerId: customerId || null,
          quantity,
          paymentMethod
        })
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || "Falha ao registrar venda.");
        return;
      }
      setSaleModalProduct(null);
      setQuantity(1);
      setCustomerId("");
      loadData();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-brass">Produtos Vendidos & PDV</h1>
        <p className="text-sm text-gray-400">
          Registre vendas de balcão com baixa automática de estoque e vínculo ao CRM do cliente.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-4 h-fit">
          {products.map((p) => (
            <div
              key={p.id}
              className="rounded-2xl border border-line bg-ink-800 p-4 flex items-center gap-3"
            >
              {p.image_url && (
                <img
                  src={p.image_url}
                  alt={p.name}
                  className="w-16 h-16 rounded-xl object-cover border border-line"
                />
              )}
              <div className="flex-1 min-w-0">
                <div className="font-bold text-sm truncate">{p.name}</div>
                <div className="text-brass font-extrabold text-sm">
                  R$ {Number(p.price).toFixed(2)}
                </div>
                <div
                  className={`text-xs font-semibold ${
                    p.stock_qty <= p.min_stock_alert ? "text-amber-400" : "text-emerald-400"
                  }`}
                >
                  Estoque: {p.stock_qty} un.
                </div>
              </div>
              <button
                type="button"
                disabled={p.stock_qty <= 0}
                onClick={() => {
                  setErrorMsg(null);
                  setSaleModalProduct(p);
                }}
                className="px-3 py-2 rounded-xl bg-brass text-ink-950 text-xs font-bold disabled:opacity-40 flex items-center gap-1"
              >
                <ShoppingCart className="w-3.5 h-3.5" /> Vender
              </button>
            </div>
          ))}
        </div>

        <div className="rounded-2xl border border-line bg-ink-800 p-5 space-y-3">
          <h2 className="font-display text-base font-bold text-brass">Histórico de Vendas</h2>
          <div className="space-y-2.5 max-h-[500px] overflow-y-auto text-xs">
            {sales.length === 0 ? (
              <p className="text-gray-400">Nenhuma venda registrada ainda.</p>
            ) : (
              sales.map((s) => (
                <div
                  key={s.id}
                  className="p-3 rounded-xl bg-ink-850 border border-line flex justify-between items-center"
                >
                  <div>
                    <div className="font-bold">
                      {s.quantity}x {s.product?.name || "Produto"}
                    </div>
                    <div className="text-gray-400">
                      {s.customer?.name || "Venda Balcão"} • {s.payment_method}
                    </div>
                  </div>
                  <div className="font-extrabold text-brass">
                    R$ {Number(s.total_price).toFixed(2)}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {saleModalProduct && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="bg-ink-800 border border-line rounded-2xl max-w-md w-full p-6">
            <div className="flex justify-between items-center mb-4">
              <h3 className="font-display text-lg font-bold text-brass">
                Vender: {saleModalProduct.name}
              </h3>
              <button type="button" onClick={() => setSaleModalProduct(null)}>
                <X className="w-5 h-5 text-gray-400" />
              </button>
            </div>

            {errorMsg && (
              <div className="mb-3 p-2.5 rounded-xl bg-red-500/15 text-red-400 text-xs">{errorMsg}</div>
            )}

            <form onSubmit={submitSale} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-gray-400 mb-1">Quantidade *</label>
                  <input
                    type="number"
                    min={1}
                    max={saleModalProduct.stock_qty}
                    value={quantity}
                    onChange={(e) => setQuantity(Number(e.target.value))}
                    className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-gray-400 mb-1">Pagamento *</label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                    className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-white"
                  >
                    <option value="PIX">PIX</option>
                    <option value="CARTAO">Cartão</option>
                    <option value="DINHEIRO">Dinheiro</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-gray-400 mb-1">Vincular Cliente (Opcional)</label>
                <select
                  value={customerId}
                  onChange={(e) => setCustomerId(e.target.value)}
                  className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-white"
                >
                  <option value="">Venda Avulsa / Balcão</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="p-3 rounded-xl bg-ink-850 flex justify-between font-bold text-sm">
                <span>Total da Venda:</span>
                <span className="text-brass">
                  R$ {(Number(saleModalProduct.price) * quantity).toFixed(2)}
                </span>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSaleModalProduct(null)}
                  className="px-4 py-2 rounded-xl bg-ink-900 border border-line"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-brass text-ink-950 font-bold"
                >
                  {saving ? "Processando..." : "Confirmar Venda"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
