"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useInvoices, Invoice } from "@/hooks/useInvoices";
import { InvoiceViewModal, DeleteConfirmModal, InvoicePDFGenerator } from "@/components/InvoiceModals";

function formatCurrency(amount: number, currency: "USD" | "EUR" | "MAD") {
  return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(amount);
}

function formatDate(dateStr: string) {
  return new Date(dateStr).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export default function DashboardPage() {
  const [user, setUser] = useState<{ email: string | null } | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [viewInvoice, setViewInvoice] = useState<Invoice | null>(null);
  const [deleteInvoiceId, setDeleteInvoiceId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [pdfInvoice, setPdfInvoice] = useState<Invoice | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [planName, setPlanName] = useState("Free");
  const [isFreePlan, setIsFreePlan] = useState(true);
  const [invoiceUsage, setInvoiceUsage] = useState(0);
  const [customerUsage, setCustomerUsage] = useState(0);
  const [invoiceLimit, setInvoiceLimit] = useState<number | null>(5);
  const [customerLimit, setCustomerLimit] = useState<number | null>(10);

  useEffect(() => {
    let cancelled = false;

    async function loadPlanUsage() {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user || cancelled) return;

        const { data: subscription } = await supabase
          .from("user_subscriptions")
          .select("plan_code, status")
          .eq("user_id", user.id)
          .maybeSingle();

        const planCode =
          subscription && ["active", "trialing"].includes(subscription.status)
            ? subscription.plan_code
            : "free";

        const { data: plan } = await supabase
          .from("plan_catalog")
          .select("plan_name, invoice_limit, customer_limit")
          .eq("plan_code", planCode)
          .single();

        const [invoiceResult, customerResult] = await Promise.all([
          supabase.rpc("get_my_invoice_usage"),
          supabase
            .from("customers")
            .select("id", { count: "exact", head: true })
            .eq("user_id", user.id),
        ]);

        if (invoiceResult.error) {
          throw invoiceResult.error;
        }

        const usageRow = Array.isArray(invoiceResult.data)
          ? invoiceResult.data[0]
          : invoiceResult.data;

        if (cancelled) return;

        setIsFreePlan(planCode === "free");
        setPlanName(plan?.plan_name ?? "Free");
        setInvoiceLimit(
          planCode === "free" ? 10 :
          planCode === "pro_starter" ? 50 :
          planCode === "pro_business" ? null :
          plan?.invoice_limit ?? 10
        );
        setCustomerLimit(
          planCode === "free" ? 10 :
          planCode === "pro_starter" ? 100 :
          planCode === "pro_business" ? null :
          plan?.customer_limit ?? 10
        );
        setInvoiceUsage(Number(planCode === "free" ? usageRow?.lifetime_count ?? 0 : usageRow?.monthly_count ?? 0));
        setCustomerUsage(customerResult.count ?? 0);
      } catch (error) {
        console.error("Failed to load plan usage:", error);
      }
    }

    loadPlanUsage();

    return () => {
      cancelled = true;
    };
  }, []);
  const router = useRouter();
  const { invoices, revenueByCurrency, totalInvoices, loading, error, refetch, deleteInvoice, updateInvoice } = useInvoices();
  const paidInvoices = invoices.filter(inv => inv.status === "Paid").length;
  const unpaidInvoices = invoices.filter(inv => inv.status !== "Paid" && inv.due_date >= new Date().toISOString().slice(0, 10)).length;
  const overdueInvoices = invoices.filter(inv => inv.status !== "Paid" && inv.due_date < new Date().toISOString().slice(0, 10)).length;

  // Auto-refresh invoices when user focuses the window or returns to the tab
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        refetch();
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [refetch]);

  const filteredInvoices = invoices.filter((invoice) => {
    const today = new Date().toISOString().slice(0, 10);
    const isOverdue = invoice.status !== "Paid" && invoice.due_date < today;

    const matchesStatus =
      statusFilter === "All" ||
      (statusFilter === "Overdue" && isOverdue) ||
      (statusFilter === "Paid" && invoice.status === "Paid") ||
      (statusFilter === "Unpaid" && invoice.status === "Unpaid");

    if (!matchesStatus) return false;
    if (!searchQuery.trim()) return true;

    const q = searchQuery.toLowerCase();
    return (
      invoice.invoice_number.toLowerCase().includes(q) ||
      invoice.customer_name.toLowerCase().includes(q) ||
      (invoice.customer_email || "").toLowerCase().includes(q)
    );
  });
  useEffect(() => {
    // Check for existing session on mount
    supabase.auth.getSession().then(({ data: { session }, error }) => {
      if (error || !session?.user) {
        router.replace("/login");
        setAuthLoading(false);
        return;
      }
      setUser({ email: session.user.email ?? null });
      setAuthLoading(false);
    });

    // Listen for auth changes (login/logout)
    const { data: authListener } = supabase.auth.onAuthStateChange(
      (event, session) => {
        if (event === "SIGNED_OUT" || !session?.user) {
          router.replace("/login");
        } else if (event === "SIGNED_IN" && session.user) {
          setUser({ email: session.user.email ?? null });
        }
      }
    );

    return () => {
      authListener?.subscription?.unsubscribe?.();
    };
  }, [router]);

  const handleLogout = async () => {
    await supabase.auth.signOut();
    router.replace("/login");
  };

  const handleViewInvoice = (invoice: Invoice) => {
    setViewInvoice(invoice);
  };

  const handleEditInvoice = (invoice: Invoice) => {
    setViewInvoice(null);
    router.push(`/edit-invoice/${invoice.id}`);
  };

  const handleDeleteClick = (invoiceId: string) => {
    setDeleteError(null);
    setDeleteInvoiceId(invoiceId);
  };

  const handleDeleteConfirm = async () => {
    if (!deleteInvoiceId) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteInvoice(deleteInvoiceId);
      setDeleteInvoiceId(null);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to delete invoice.";
      setDeleteError(msg);
    } finally {
      setDeleting(false);
    }
  };

  const handleTogglePayment = async (invoice: Invoice) => {

    const newStatus = invoice.status === "Paid" ? "Unpaid" : "Paid";

    try {
      await updateInvoice(invoice.id, { status: newStatus });
      await refetch();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Failed to update payment status.");
    }
  };

  const handleDownloadPDF = (invoice: Invoice) => {
    setPdfInvoice(invoice);
  };

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-zinc-50 dark:bg-black">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-black">
      <nav className="bg-white dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between h-16 items-center">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 bg-blue-600 rounded-lg flex items-center justify-center text-white font-bold">
                VI
              </div>
              <span className="text-xl font-bold text-zinc-900 dark:text-white">Vafana Invoice</span>
            </div>
            <div className="flex items-center gap-4">
              <Link href="/plans" className="text-sm font-medium text-zinc-600 dark:text-zinc-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors" title="View Plans & Billing">
                {planName} Plan
              </Link>
              <button
                onClick={handleLogout}
                className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white text-sm font-medium rounded-lg transition-colors"
              >
                Logout
              </button>
            </div>
          </div>
        </div>
      </nav>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-xl p-4 sm:p-6 lg:p-8">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
            <div>
              <h1 className="text-2xl font-bold text-zinc-900 dark:text-white">
                Dashboard
              </h1>
              <p className="text-zinc-600 dark:text-zinc-400 mt-1">
                Welcome back, {user?.email || "User"}
              </p>
            </div>
            <div className="flex items-center gap-3">
              <Link
                href="/create-invoice"
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg transition-colors shadow-lg shadow-blue-500/20 hover:shadow-blue-500/30 whitespace-nowrap"
              >
                Create Invoice
              </Link>
              <Link href="/customers" className="px-3 py-2 text-sm font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap">Customers</Link>
              <Link href="/company-profile" className="px-3 py-2 text-sm font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap">Company Profile</Link>
              <Link href="/plans" className="px-3 py-2 text-sm font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap">Plans &amp; Billing</Link>
              <div className="w-10 h-10 sm:w-12 sm:h-12 bg-blue-100 dark:bg-blue-900 rounded-full flex items-center justify-center text-blue-600 dark:text-blue-400 font-bold shrink-0">
                {user?.email?.charAt(0).toUpperCase() || "U"}
              </div>
            </div>
          </div>

          {error && (
            <div className="mb-6 p-4 rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-sm">
              Failed to load invoices: {error}
              <button
                onClick={refetch}
                className="ml-3 px-3 py-1 text-xs font-medium text-red-700 dark:text-red-300 underline hover:no-underline"
              >
                Retry
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 mb-8">
            <div className="bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl p-6">
              <h3 className="text-sm font-medium text-zinc-500 dark:text-zinc-400 mb-3">
                Invoices
              </h3>
              {loading ? (
                <div className="animate-pulse space-y-3">
                  <div className="h-8 bg-zinc-200 dark:bg-zinc-700 rounded w-1/4"></div>
                  <div className="h-4 bg-zinc-200 dark:bg-zinc-700 rounded w-1/2"></div>
                </div>
              ) : totalInvoices === 0 ? (
                <>
                  <div className="text-3xl font-bold text-zinc-900 dark:text-white">0</div>
                  <p className="text-xs text-zinc-500 dark:text-zinc-500 mt-2">No invoices yet</p>
                </>
              ) : (
                <>
                  <div className="text-3xl font-bold text-zinc-900 dark:text-white">{totalInvoices}</div>
                  <p className="text-xs text-zinc-500 dark:text-zinc-500 mt-2">
                    {totalInvoices} invoice{totalInvoices !== 1 ? "s" : ""}
                  </p>
                </>
              )}
            </div>

            <div className="bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl p-6">
              <h3 className="text-sm font-medium text-zinc-500 dark:text-zinc-400 mb-3">Paid Invoices</h3>
              <div className="text-3xl font-bold text-green-600">{paidInvoices}</div>
            </div>

            <div className="bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl p-6">
              <h3 className="text-sm font-medium text-zinc-500 dark:text-zinc-400 mb-3">Unpaid Invoices</h3>
              <div className="text-3xl font-bold text-amber-600">{unpaidInvoices}</div>
            </div>

            <div className="bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl p-6">
              <h3 className="text-sm font-medium text-zinc-500 dark:text-zinc-400 mb-3">Overdue Invoices</h3>
              <div className="text-3xl font-bold text-red-600">{overdueInvoices}</div>
            </div>

            <div className="bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl p-6">
              <h3 className="text-sm font-medium text-zinc-500 dark:text-zinc-400 mb-3">
                Revenue by Currency
              </h3>
              {loading ? (
                <div className="animate-pulse space-y-3">
                  <div className="h-8 bg-zinc-200 dark:bg-zinc-700 rounded w-1/4"></div>
                  <div className="h-4 bg-zinc-200 dark:bg-zinc-700 rounded w-1/2"></div>
                  <div className="h-4 bg-zinc-200 dark:bg-zinc-700 rounded w-1/2"></div>
                  <div className="h-4 bg-zinc-200 dark:bg-zinc-700 rounded w-1/2"></div>
                </div>
              ) : totalInvoices === 0 ? (
                <div className="space-y-2 text-sm text-zinc-500 dark:text-zinc-400">
                  <div>USD: <span className="font-medium text-zinc-900 dark:text-white">{formatCurrency(0, "USD")}</span></div>
                  <div>EUR: <span className="font-medium text-zinc-900 dark:text-white">{formatCurrency(0, "EUR")}</span></div>
                  <div>MAD: <span className="font-medium text-zinc-900 dark:text-white">{formatCurrency(0, "MAD")}</span></div>
                </div>
              ) : (
                <div className="space-y-2 text-sm">
                  <div>USD: <span className="font-semibold text-zinc-900 dark:text-white">{formatCurrency(revenueByCurrency.USD, "USD")}</span></div>
                  <div>EUR: <span className="font-semibold text-zinc-900 dark:text-white">{formatCurrency(revenueByCurrency.EUR, "EUR")}</span></div>
                  <div>MAD: <span className="font-semibold text-zinc-900 dark:text-white">{formatCurrency(revenueByCurrency.MAD, "MAD")}</span></div>
                </div>
              )}
            </div>

            <div className="bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl p-6">
              <h3 className="text-sm font-medium text-zinc-500 dark:text-zinc-400 mb-3">
                Plan
              </h3>
              <div className="text-3xl font-bold text-zinc-900 dark:text-white">{planName}</div>
              <div className="mt-4 space-y-3">
                <div>
                  <div className="flex justify-between text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                    <span>{isFreePlan ? "Lifetime invoices" : "Monthly invoices"}</span>
                    <span>{invoiceUsage} / {invoiceLimit ?? "Unlimited"}</span>
                  </div>
                  {invoiceLimit !== null && (
                    <div className="h-2 rounded-full bg-zinc-200 dark:bg-zinc-700 overflow-hidden">
                      <div className="h-full rounded-full bg-blue-600" style={{ width: `${Math.min((invoiceUsage / invoiceLimit) * 100, 100)}%` }} />
                    </div>
                  )}
                </div>
                <div>
                  <div className="flex justify-between text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                    <span>Customers</span>
                    <span>{customerUsage} / {customerLimit ?? "Unlimited"}</span>
                  </div>
                  {customerLimit !== null && (
                    <div className="h-2 rounded-full bg-zinc-200 dark:bg-zinc-700 overflow-hidden">
                      <div className="h-full rounded-full bg-emerald-600" style={{ width: `${Math.min((customerUsage / customerLimit) * 100, 100)}%` }} />
                    </div>
                  )}
                </div>
              </div>
              <div className="mt-3">
                <Link href="/plans" className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1">
                  <span>View plans &amp; upgrade</span>
                  <span>&rarr;</span>
                </Link>
              </div>
            </div>
          </div>

          {/* Invoices List */}
          <div className="mb-8">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
              <h2 className="text-lg font-semibold text-zinc-900 dark:text-white">Your Invoices</h2>
              <div className="flex items-center gap-3 w-full sm:w-auto">
                {invoices.length > 0 && (
                  <div className="relative flex-1 sm:w-64">
                    <input
                      type="text"
                      placeholder="Search invoices..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="w-full px-3 py-1.5 text-sm rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-white placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    {searchQuery && (
                      <button
                        onClick={() => setSearchQuery("")}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"
                      >
                        Ã—
                      </button>
                    )}
                  </div>
                )}
                {invoices.length > 0 && (
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="px-3 py-1.5 text-sm rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="All">All Statuses</option>
                    <option value="Paid">Paid</option>
                    <option value="Unpaid">Unpaid</option>
                    <option value="Overdue">Overdue</option>
                  </select>
                )}
                <Link
                  href="/create-invoice"
                  className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  + New Invoice
                </Link>
              </div>
            </div>

            {loading ? (
              <div className="animate-pulse space-y-4">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl p-4">
                    <div className="h-4 bg-zinc-200 dark:bg-zinc-700 rounded w-1/4 mb-2"></div>
                    <div className="h-3 bg-zinc-200 dark:bg-zinc-700 rounded w-1/2"></div>
                  </div>
                ))}
              </div>
            ) : invoices.length === 0 ? (
              <div className="bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl p-12 text-center">
                <svg className="mx-auto h-12 w-12 text-zinc-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
                <h3 className="mt-4 text-lg font-medium text-zinc-900 dark:text-white">No invoices yet</h3>
                <p className="mt-2 text-zinc-500 dark:text-zinc-400">Create your first invoice to get started.</p>
                <Link
                  href="/create-invoice"
                  className="mt-4 inline-block px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg transition-colors"
                >
                  Create Invoice
                </Link>
              </div>
            ) : filteredInvoices.length === 0 ? (
              <div className="bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl p-8 text-center">
                <p className="text-zinc-600 dark:text-zinc-400 text-sm">No invoices found matching &quot;{searchQuery}&quot;</p>
                <button
                  onClick={() => setSearchQuery("")}
                  className="mt-3 text-xs text-blue-600 dark:text-blue-400 font-medium hover:underline"
                >
                  Clear search
                </button>
              </div>
            ) : (
              <div className="bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl overflow-x-auto">
                <table className="w-full">
                  <thead className="bg-zinc-50 dark:bg-zinc-900/50 border-b border-zinc-200 dark:border-zinc-700">
                    <tr>
                      <th className="text-left px-4 sm:px-6 py-3 text-xs font-medium text-zinc-500 dark:text-zinc-400 uppercase tracking-wider">Invoice</th>
                      <th className="text-left px-4 sm:px-6 py-3 text-xs font-medium text-zinc-500 dark:text-zinc-400 uppercase tracking-wider hidden md:table-cell">Customer</th>
                      <th className="text-left px-4 sm:px-6 py-3 text-xs font-medium text-zinc-500 dark:text-zinc-400 uppercase tracking-wider hidden lg:table-cell">Date</th>
                      <th className="text-left px-4 sm:px-6 py-3 text-xs font-medium text-zinc-500 dark:text-zinc-400 uppercase tracking-wider hidden lg:table-cell">Due Date</th>
                      <th className="text-right px-4 sm:px-6 py-3 text-xs font-medium text-zinc-500 dark:text-zinc-400 uppercase tracking-wider">Amount</th>
                      <th className="text-right px-4 sm:px-6 py-3 text-xs font-medium text-zinc-500 dark:text-zinc-400 uppercase tracking-wider">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200 dark:divide-zinc-700">
                    {filteredInvoices.map((invoice) => (
                      <tr key={invoice.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-900/50 transition-colors">
                        <td className="px-4 sm:px-6 py-4">
                          <div className="font-medium text-zinc-900 dark:text-white">#{invoice.invoice_number}</div>
                          <div className="text-xs text-zinc-600 dark:text-zinc-400 md:hidden mt-0.5 truncate max-w-[140px]">{invoice.customer_name}</div>
                          <div className="text-xs text-zinc-500 dark:text-zinc-500">{(invoice.items || []).length} item{(invoice.items || []).length !== 1 ? "s" : ""}</div>
                        </td>
                        <td className="px-4 sm:px-6 py-4 hidden md:table-cell">
                          <div className="text-sm text-zinc-900 dark:text-white">{invoice.customer_name}</div>
                          <div className="text-xs text-zinc-500 dark:text-zinc-400">{invoice.customer_email}</div>
                        </td>
                        <td className="px-4 sm:px-6 py-4 hidden lg:table-cell text-sm text-zinc-600 dark:text-zinc-400">
                          {formatDate(invoice.invoice_date)}
                        </td>
                        <td className="px-4 sm:px-6 py-4 hidden lg:table-cell text-sm text-zinc-600 dark:text-zinc-400">
                          {formatDate(invoice.due_date)}
                        </td>
                        <td className="px-4 sm:px-6 py-4 text-right">
                          <div className="font-semibold text-zinc-900 dark:text-white">
                            {formatCurrency(invoice.total, invoice.currency)}
                          </div>
                          <div className="text-xs text-zinc-500 dark:text-zinc-400">{invoice.currency}</div>
                        </td>
                        <td className="px-4 sm:px-6 py-4 text-right">
                          <div className="flex items-center justify-end gap-1 sm:gap-2">
                            <button
                              type="button"
                              onClick={() => handleTogglePayment(invoice)}
                              className="px-2 py-1 text-xs font-medium rounded-lg bg-amber-100 text-amber-700 hover:bg-amber-200 whitespace-nowrap"
                              title="Mark as paid"
                            >
                              {invoice.status === "Paid" ? "Paid" : "Mark as Paid"}
                            </button>
                            <button
                              onClick={() => handleViewInvoice(invoice)}
                              className="p-1.5 sm:p-2 text-zinc-500 hover:text-blue-600 dark:hover:text-blue-400 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-700/60 transition-colors"
                              title="View"
                            >
                              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                              </svg>
                            </button>
                            <button
                              onClick={() => handleEditInvoice(invoice)}
                              className="p-1.5 sm:p-2 text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-700/60 transition-colors"
                              title="Edit"
                            >
                              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                              </svg>
                            </button>
                            <button
                              onClick={() => handleDeleteClick(invoice.id)}
                              className="p-1.5 sm:p-2 text-zinc-500 hover:text-red-600 dark:hover:text-red-400 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-700/60 transition-colors"
                              title="Delete"
                            >
                              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                              </svg>
                            </button>
                            <button
                              onClick={() => handleDownloadPDF(invoice)}
                              className="p-1.5 sm:p-2 text-zinc-500 hover:text-green-600 dark:hover:text-green-400 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-700/60 transition-colors"
                              title="Download PDF"
                            >
                              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                              </svg>
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {totalInvoices === 0 && (<div className="mt-8 p-6 bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-lg">
            <h3 className="text-sm font-medium text-blue-900 dark:text-blue-100 mb-2">
              Getting Started
            </h3>
            <p className="text-sm text-blue-800 dark:text-blue-200">
              You are logged in to Vafana Invoice. Create your first invoice to
              get started. The Free plan includes basic invoicing features.
            </p>
          </div>)}
        </div>
      </main>

      {/* View Invoice Modal */}
      <InvoiceViewModal
        invoice={viewInvoice}
        onClose={() => setViewInvoice(null)}
        onEdit={() => {
          if (viewInvoice) {
            handleEditInvoice(viewInvoice);
          }
        }}
        onDelete={() => {
          if (viewInvoice) {
            setViewInvoice(null);
            handleDeleteClick(viewInvoice.id);
          }
        }}
        onDownloadPDF={() => {
          if (viewInvoice) {
            handleDownloadPDF(viewInvoice);
          }
        }}
      />

      {/* Delete Confirmation Modal */}
      <DeleteConfirmModal
        isOpen={!!deleteInvoiceId}
        onClose={() => {
          setDeleteInvoiceId(null);
          setDeleteError(null);
        }}
        onConfirm={handleDeleteConfirm}
        loading={deleting}
        error={deleteError}
      />

      {/* PDF Generator - triggers download when pdfInvoice is set */}
      {pdfInvoice && (
        <InvoicePDFGenerator
          invoice={pdfInvoice}
          onClose={() => setPdfInvoice(null)}
        />
      )}
    </div>
  );
}




















