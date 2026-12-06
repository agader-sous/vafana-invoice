"use client";

import { useState, useCallback, useEffect, Suspense } from "react";
import { supabase } from "@/lib/supabase";
import { useRouter, useParams } from "next/navigation";
import Link from "next/link";
import { getAuthErrorMessage } from "@/lib/auth-errors";

const CURRENCIES = ["USD", "EUR", "MAD"] as const;

function fmt(amount: number, cur: string) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: cur }).format(amount);
}

type Item = { id: string; desc: string; qty: number; price: number };

type Form = {
  invNum: string; invDate: string; dueDate: string;
  custName: string; custEmail: string; custAddr: string;
  currency: (typeof CURRENCIES)[number];
  items: Item[]; taxPct: number; notes: string;
};

function EditInvoiceContent() {
  const router = useRouter();
  const params = useParams();
  const invoiceId = params.id as string;
  const [uid, setUid] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");

  const [f, setF] = useState<Form>({
    invNum: "",
    invDate: "",
    dueDate: "",
    custName: "", custEmail: "", custAddr: "", currency: "USD",
    items: [{ id: "item-init", desc: "", qty: 1, price: 0 }],
    taxPct: 0, notes: "",
  });

  const sub = Math.round(f.items.reduce((a, i) => a + i.qty * i.price, 0) * 100) / 100;
  const tax = Math.round(((sub * f.taxPct) / 100) * 100) / 100;
  const total = Math.round((sub + tax) * 100) / 100;

  const val = (): string | null => {
    if (!f.custName.trim()) return "Customer name is required.";
    if (!f.custEmail.trim()) return "Customer email is required.";
    if (!f.custAddr.trim()) return "Customer address is required.";
    if (!f.invDate || !f.dueDate) return "Dates are required.";
    if (f.items.length === 0) return "Add at least one item.";
    for (const i of f.items) {
      if (!i.desc.trim()) return "Item description required.";
      if (!i.qty || i.qty <= 0) return "Quantity must be > 0.";
      if (i.price < 0) return "Price must be >= 0.";
    }
    return null;
  };

  const updItem = useCallback((idx: number, k: keyof Item, v: string | number) => {
    setF(p => { const n = [...p.items]; n[idx] = { ...n[idx], [k]: v as Item[typeof k] }; return { ...p, items: n }; });
  }, []);

  const addItem = useCallback(() => setF(p => ({ ...p, items: [...p.items, { id: crypto.randomUUID(), desc: "", qty: 1, price: 0 }] })), []);
  const remItem = useCallback((idx: number) => setF(p => ({ ...p, items: p.items.filter((_, i) => i !== idx) })), []);

  // Load invoice data on mount
  useEffect(() => {
    const loadInvoice = async () => {
      const { data: { session }, error: e } = await supabase.auth.getSession();
      if (e || !session?.user) { router.replace("/login"); return; }
      setUid(session.user.id);

      setLoading(true);
      try {
        const { data, error } = await supabase
          .from("invoices")
          .select("invoice_number, invoice_date, due_date, customer_name, customer_email, customer_address, currency, items, tax_percentage, notes")
          .eq("id", invoiceId)
          .eq("user_id", session.user.id)
          .single();

        if (error) throw error;
        if (!data) { router.replace("/dashboard"); return; }

        // Transform items from database format to form format with safe fallback IDs
        const rawItems: unknown[] = Array.isArray(data.items) ? data.items : [];
        const items: Item[] = rawItems.length > 0
          ? rawItems.map((value, idx) => {
              const item = value !== null && typeof value === "object"
                ? value as Record<string, unknown>
                : {};

              return {
                id: typeof item.id === "string" && item.id
                  ? item.id
                  : `item-${invoiceId}-${idx}-${Date.now()}`,
                desc: typeof item.description === "string" ? item.description : "",
                qty: Number(item.quantity) || 1,
                price: Number(item.unit_price) || 0,
              };
            })
          : [{ id: crypto.randomUUID(), desc: "", qty: 1, price: 0 }];

        setF({
          invNum: data.invoice_number,
          invDate: data.invoice_date,
          dueDate: data.due_date,
          custName: data.customer_name,
          custEmail: data.customer_email,
          custAddr: data.customer_address,
          currency: data.currency,
          items,
          taxPct: Number(data.tax_percentage) || 0,
          notes: data.notes ?? "",
        });
      } catch (err: unknown) {
        setErr(getAuthErrorMessage(err instanceof Error ? err.message : "Failed to load invoice."));
        setTimeout(() => router.replace("/dashboard"), 2000);
      } finally {
        setLoading(false);
      }
    };

    loadInvoice();
  }, [invoiceId, router]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(""); setOk("");
    const v = val(); if (v) { setErr(v); return; }
    if (!uid) { setErr("Login required."); return; }
    setSaving(true);
    try {
      const { error: se } = await supabase.from("invoices").update({
        invoice_number: f.invNum,
        invoice_date: f.invDate,
        due_date: f.dueDate,
        customer_name: f.custName.trim(),
        customer_email: f.custEmail.trim(),
        customer_address: f.custAddr.trim(),
        currency: f.currency,
        items: f.items.map(i => ({
          id: i.id || crypto.randomUUID(),
          description: i.desc.trim(),
          quantity: Number(i.qty) || 1,
          unit_price: Number(i.price) || 0,
        })),
        subtotal: sub,
        tax_percentage: Number(f.taxPct) || 0,
        tax_amount: tax,
        total,
        notes: f.notes.trim(),
      }).eq("id", invoiceId).eq("user_id", uid);
      
      setSaving(false);
      if (se) { setErr(se.message || "Failed to update invoice."); return; }
      setOk("Invoice updated!");
      setTimeout(() => router.replace("/dashboard"), 1000);
    } catch (err: unknown) {
      setSaving(false);
      setErr(getAuthErrorMessage(err instanceof Error ? err.message : "Unexpected error."));
    }
  };

  const cancel = () => router.replace("/dashboard");

  if (loading || !uid) return <div className="min-h-screen flex items-center justify-center bg-zinc-50 dark:bg-black"><div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div></div>;

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-black">
      <nav className="bg-white dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between h-16 items-center">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 bg-blue-600 rounded-lg flex items-center justify-center text-white font-bold">VI</div>
              <span className="text-xl font-bold text-zinc-900 dark:text-white">Vafana Invoice</span>
            </div>
            <div className="flex items-center gap-4">
              <Link href="/dashboard" className="px-4 py-2 text-sm font-medium text-zinc-600 dark:text-zinc-300 hover:text-blue-600 dark:hover:text-blue-400 transition-colors">Back to Dashboard</Link>
            </div>
          </div>
        </div>
      </nav>
      <main className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-xl p-8 sm:p-10">
          <div className="flex items-center justify-between mb-8">
            <div>
              <h1 className="text-2xl font-bold text-zinc-900 dark:text-white">Edit Invoice</h1>
              <p className="text-zinc-600 dark:text-zinc-400 mt-1">Update the invoice details below.</p>
            </div>
            <span className="text-sm font-medium text-zinc-500 dark:text-zinc-400 bg-zinc-100 dark:bg-zinc-800 px-3 py-1 rounded-full">#{f.invNum}</span>
          </div>
          {err && <div className="mb-6 p-4 rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-sm">{err}</div>}
          {ok && <div className="mb-6 p-4 rounded-lg bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 text-green-700 dark:text-green-300 text-sm">{ok}</div>}
          <form onSubmit={save} className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div><label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-2">Invoice Number</label><input type="text" required value={f.invNum} onChange={e => setF(p => ({ ...p, invNum: e.target.value }))} className="w-full px-4 py-3 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"/></div>
              <div><label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-2">Invoice Date</label><input type="date" required value={f.invDate} onChange={e => setF(p => ({ ...p, invDate: e.target.value }))} className="w-full px-4 py-3 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"/></div>
              <div><label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-2">Due Date</label><input type="date" required value={f.dueDate} onChange={e => setF(p => ({ ...p, dueDate: e.target.value }))} className="w-full px-4 py-3 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"/></div>
              <div><label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-2">Currency</label><select value={f.currency} onChange={e => setF(p => ({ ...p, currency: e.target.value as (typeof CURRENCIES)[number] }))} className="w-full px-4 py-3 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none">{CURRENCIES.map(c => <option key={c} value={c}>{c}</option>)}</select></div>
            </div>

            <div className="bg-zinc-50 dark:bg-zinc-800/50 rounded-xl p-6">
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 mb-4 flex items-center gap-2"><span>ðŸ‘¤</span> Customer Details</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div><label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-2">Customer Name</label><input type="text" required value={f.custName} onChange={e => setF(p => ({ ...p, custName: e.target.value }))} placeholder="John Doe" className="w-full px-4 py-3 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"/></div>
                <div><label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-2">Customer Email</label><input type="email" required value={f.custEmail} onChange={e => setF(p => ({ ...p, custEmail: e.target.value }))} placeholder="john@example.com" className="w-full px-4 py-3 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"/></div>
                <div className="md:col-span-2"><label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-2">Customer Address</label><input type="text" required value={f.custAddr} onChange={e => setF(p => ({ ...p, custAddr: e.target.value }))} placeholder="123 Main Street, City, Country" className="w-full px-4 py-3 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"/></div>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2"><span>ðŸ“¦</span> Invoice Items</h2>
                <button type="button" onClick={addItem} disabled={saving} className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-300 text-white text-sm font-medium rounded-lg transition-colors">+ Add Item</button>
              </div>
              <div className="space-y-4">
                {f.items.map((i, idx) => (
                  <div key={i.id} className="border border-zinc-300 dark:border-zinc-700 rounded-xl p-4 bg-white dark:bg-zinc-800">
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
                      <div><label className="block text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-1">Description</label><input type="text" value={i.desc} onChange={e => updItem(idx, "desc", e.target.value)} className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"/></div>
                      <div><label className="block text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-1">Quantity</label><input type="number" min="1" value={i.qty} onChange={e => updItem(idx, "qty", Math.max(1, parseInt(e.target.value) || 1))} className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"/></div>
                      <div><label className="block text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-1">Unit Price ({f.currency})</label><input type="number" min="0" step="0.01" value={i.price} onChange={e => updItem(idx, "price", parseFloat(e.target.value) || 0)} className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"/></div>
                      <div className="flex items-end"><button type="button" onClick={() => remItem(idx)} disabled={f.items.length === 1 || saving} className="w-full px-3 py-2 bg-red-100 dark:bg-red-900/20 hover:bg-red-200 dark:hover:bg-red-900/40 disabled:opacity-50 text-red-600 dark:text-red-400 text-sm font-medium rounded-lg transition-colors">Remove</button></div>
                    </div>
                    <div className="mt-2 pt-2 border-t border-zinc-200 dark:border-zinc-700 flex items-baseline gap-2"><span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Line Total:</span><span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{fmt(i.qty * i.price, f.currency)}</span></div>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-zinc-50 dark:bg-zinc-800/50 rounded-xl p-6">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div><label className="block text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-1">Subtotal</label><div className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">{fmt(sub, f.currency)}</div></div>
                <div><label className="block text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-1">Tax ({f.taxPct}%)</label><div className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">{fmt(tax, f.currency)}</div></div>
                <div className="pt-8 md:pt-0"><div className="text-lg font-bold text-zinc-900 dark:text-zinc-100 border-t border-zinc-200 dark:border-zinc-700 pt-2">Total</div><div className="text-2xl font-bold text-blue-600 dark:text-blue-400 mt-1">{fmt(total, f.currency)}</div></div>
              </div>
              <div className="mt-6"><label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-2">Tax Percentage</label><input type="number" min="0" max="100" step="0.01" value={f.taxPct} onChange={e => setF(p => ({ ...p, taxPct: parseFloat(e.target.value) || 0 }))} className="w-full px-4 py-3 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"/></div>
            </div>
            <div><label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-2">Notes</label><textarea rows={3} value={f.notes} onChange={e => setF(p => ({ ...p, notes: e.target.value }))} placeholder="Additional notes..." className="w-full px-4 py-3 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"/></div>
            <div className="flex flex-col sm:flex-row gap-4 pt-6">
              <button type="button" onClick={cancel} disabled={saving} className="w-full sm:w-auto px-6 py-3 border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors font-medium rounded-lg">Cancel</button>
              <button type="submit" disabled={saving} className="w-full sm:w-auto px-6 py-3 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-300 text-white font-semibold rounded-lg transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2">{saving ? "Saving Invoice..." : "Save Invoice"}</button>
            </div>
          </form>
        </div>
      </main>
    </div>
  );
}

export default function EditInvoicePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-zinc-50 dark:bg-black">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
        </div>
      }
    >
      <EditInvoiceContent />
    </Suspense>
  );
}
