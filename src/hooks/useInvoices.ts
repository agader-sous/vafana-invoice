"use client";

import { useEffect, useState, useCallback } from "react";
import { supabase } from "@/lib/supabase";

export type InvoiceItem = {
  id: string;
  description: string;
  quantity: number;
  unit_price: number;
};

export type Invoice = {
  id: string;
  invoice_number: string;
  invoice_date: string;
  due_date: string;
  customer_name: string;
  customer_email: string;
  customer_address: string;
  currency: "USD" | "EUR" | "MAD";
  subtotal: number;
  tax_percentage: number;
  tax_amount: number;
  total: number;
  status: "Paid" | "Unpaid";
  notes: string | null;
  created_at: string;
  items: InvoiceItem[];
};

export type RevenueByCurrency = {
  USD: number;
  EUR: number;
  MAD: number;
};

export function useInvoices() {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchInvoices = useCallback(async () => {
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    setLoading(true);
    setError(null);
    if (authError || !user) {
      setError("Not authenticated");
      setLoading(false);
      return;
    }

    const { data, error: fetchError } = await supabase
      .from("invoices")
      .select(
        "id, invoice_number, invoice_date, due_date, customer_name, customer_email, customer_address, currency, subtotal, tax_percentage, tax_amount, total, status, notes, created_at, items"
      )
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });

    if (fetchError) {
      setError(fetchError.message);
    } else {
      const normalizedInvoices: Invoice[] = (data ?? []).map((inv) => {
        const rawItems = Array.isArray(inv.items) ? inv.items : [];
        const normalizedItems: InvoiceItem[] = rawItems.map((value: unknown, idx: number) => {
          const item = value !== null && typeof value === "object"
            ? value as Record<string, unknown>
            : {};

          return {
            id: typeof item.id === "string" && item.id ? item.id : `item-${inv.id || "inv"}-${idx}`,
            description: typeof item.description === "string" ? item.description : "",
            quantity: Number(item.quantity) || 1,
            unit_price: Number(item.unit_price) || 0,
          };
        });

        return {
          ...inv,
          subtotal: Number(inv.subtotal) || 0,
          tax_percentage: Number(inv.tax_percentage) || 0,
          tax_amount: Number(inv.tax_amount) || 0,
          total: Number(inv.total) || 0,
          status: inv.status === "Paid" ? "Paid" : "Unpaid",
          items: normalizedItems,
        };
      });

      setInvoices(normalizedInvoices);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void Promise.resolve().then(() => fetchInvoices());
  }, [fetchInvoices]);

  const deleteInvoice = useCallback(async (invoiceId: string) => {
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      throw new Error("Not authenticated");
    }

    const { error } = await supabase
      .from("invoices")
      .delete()
      .eq("id", invoiceId)
      .eq("user_id", user.id);

    if (error) {
      throw new Error(error.message);
    }

    // Optimistically update local state
    setInvoices(prev => prev.filter(inv => inv.id !== invoiceId));
  }, []);

  const updateInvoice = useCallback(async (invoiceId: string, updates: Partial<Invoice>) => {
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      throw new Error("Not authenticated");
    }

    const { data, error } = await supabase
      .from("invoices")
      .update(updates)
      .eq("id", invoiceId)
      .eq("user_id", user.id)
      .select("id");

    if (error) {
      throw new Error(error.message);
    }

    if (!data || data.length === 0) {
      throw new Error("Invoice was not updated. Check your permissions or invoice ownership.");
    }

    // Optimistically update local state
    setInvoices(prev => prev.map(inv => inv.id === invoiceId ? { ...inv, ...updates } : inv));
  }, []);

  const revenueByCurrency: RevenueByCurrency = invoices.reduce(
    (acc, inv) => {
      const cur = inv.currency as keyof RevenueByCurrency;
      if (cur in acc) {
        acc[cur] = Math.round((acc[cur] + (Number(inv.total) || 0)) * 100) / 100;
      }
      return acc;
    },
    { USD: 0, EUR: 0, MAD: 0 }
  );

  const totalInvoices = invoices.length;

  return {
    invoices,
    revenueByCurrency,
    totalInvoices,
    loading,
    error,
    refetch: fetchInvoices,
    deleteInvoice,
    updateInvoice,
  };
}



