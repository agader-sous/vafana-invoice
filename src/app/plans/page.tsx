"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { supabase } from "@/lib/supabase";

export type PlanTier = {
  code: string;
  name: string;
  price: number;
  period: string;
  description: string;
  invoiceLimit: number | null; // null = unlimited
  customerLimit: number | null; // null = unlimited
  popular?: boolean;
  features: string[];
};

const CANONICAL_PLANS: PlanTier[] = [
  {
    code: "free",
    name: "Free",
    price: 0,
    period: "month",
    description: "Essential invoicing tools for freelancers and independent contractors.",
    invoiceLimit: 10,
    customerLimit: 10,
    features: [
      "10 lifetime invoices (never reset)",
      "Up to 10 customer records",
      "Multi-currency support (USD, EUR, MAD)",
      "Automated tax & total calculations",
      "Clean PDF invoice generation",
      "Company logo branding",
      "Real-time payment status tracking",
    ],
  },
  {
    code: "starter",
    name: "Pro Starter",
    price: 19.99,
    period: "month",
    description: "Ideal for active freelancers and consultants with regular clients.",
    invoiceLimit: 50,
    customerLimit: 100,
    popular: true,
    features: [
      "50 invoices per month",
      "Up to 100 customer records",
      "Multi-currency support (USD, EUR, MAD)",
      "Automated tax & financial rounding",
      "Fast PDF downloads with auto-table layout",
      "Saved customer autocomplete",
      "Company logo & business details on PDFs",
      "Standard email & priority support",
    ],
  },
  {
    code: "business",
    name: "Pro Business",
    price: 49,
    period: "month",
    description: "For agencies and expanding businesses requiring unlimited invoicing capacity.",
    invoiceLimit: null,
    customerLimit: null,
    features: [
      "Unlimited invoices per month",
      "Unlimited customer records",
      "All currencies and custom tax percentages",
      "High-priority PDF generation",
      "Comprehensive company branding & styling",
      "Full invoice search and instant status filters",
      "Early access to new features",
      "Dedicated 24/7 priority support",
    ],
  },
];

function isPlanMatch(tierCode: string, currentCode: string): boolean {
  if (!currentCode) return false;
  const t = tierCode.toLowerCase();
  const c = currentCode.toLowerCase();
  if (t === c) return true;
  if (t === "starter" && (c === "pro_starter" || c === "pro-starter" || c === "starter")) return true;
  if (t === "business" && (c === "pro_business" || c === "pro-business" || c === "business")) return true;
  return false;
}

export default function PlansPage() {
  const router = useRouter();

  // Authentication & User State
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [userEmail, setUserEmail] = useState<string | null>(null);

  // Dynamic Plans State (always populated with 3 plans)
  const [plans, setPlans] = useState<PlanTier[]>(CANONICAL_PLANS);

  // Subscription state (for authenticated users)
  const [currentPlanCode, setCurrentPlanCode] = useState<string>("free");
  const [currentPlanName, setCurrentPlanName] = useState<string>("Free");
  const [subscriptionStatus, setSubscriptionStatus] = useState<string>("active");

  // Usage state (for authenticated users)
  const [invoiceUsage, setInvoiceUsage] = useState<number>(0);
  const [customerUsage, setCustomerUsage] = useState<number>(0);
  const [invoiceLimit, setInvoiceLimit] = useState<number | null>(10);
  const [customerLimit, setCustomerLimit] = useState<number | null>(10);

  // Upgrade Modal State
  const [selectedPlanForUpgrade, setSelectedPlanForUpgrade] = useState<PlanTier | null>(null);
  const [billingCycle, setBillingCycle] = useState<"monthly" | "yearly">("monthly");

  useEffect(() => {
    let cancelled = false;

    async function initializePlansAndUser() {
      try {
        // 1. Fetch plans from Supabase plan_catalog
        // Note: The physical table in Postgres contains: plan_code, plan_name, invoice_limit, customer_limit, created_at
        let activePlans: PlanTier[] = [...CANONICAL_PLANS];

        try {
          const { data: catalogRows, error: catalogError } = await supabase
            .from("plan_catalog")
            .select("plan_code, plan_name, invoice_limit, customer_limit");

          if (!catalogError && Array.isArray(catalogRows) && catalogRows.length > 0) {
            activePlans = CANONICAL_PLANS.map((canonical) => {
              const matchedRow = catalogRows.find(
                (r) => r.plan_code && isPlanMatch(canonical.code, r.plan_code)
              );
              if (matchedRow) {
                return {
                  ...canonical,
                  name: matchedRow.plan_name || canonical.name,
                  invoiceLimit: matchedRow.invoice_limit !== undefined ? matchedRow.invoice_limit : canonical.invoiceLimit,
                  customerLimit: matchedRow.customer_limit !== undefined ? matchedRow.customer_limit : canonical.customerLimit,
                };
              }
              return canonical;
            });
          }
        } catch (catErr) {
          console.warn("Notice: plan_catalog query fallback used.", catErr);
        }

        if (cancelled) return;
        setPlans(activePlans);

        // 2. Check user session
        const { data: { session }, error: sessionError } = await supabase.auth.getSession();
        const user = session?.user;

        if (sessionError || !user) {
          // Public visitor: Keep 3 plans visible, do not redirect
          setIsAuthenticated(false);
          setUserEmail(null);
          setCurrentPlanCode("");
          return;
        }

        setIsAuthenticated(true);
        setUserEmail(user.email ?? "User");

        // 3. Retrieve user subscription
        let activeCode = "free";
        let subStatus = "active";

        try {
          const { data: subData, error: subError } = await supabase
            .from("user_subscriptions")
            .select("plan_code, status")
            .eq("user_id", user.id)
            .maybeSingle();

          if (!subError && subData) {
            if (["active", "trialing"].includes(subData.status)) {
              activeCode = subData.plan_code || "free";
              subStatus = subData.status;
            }
          }
        } catch (subErr) {
          console.warn("Notice: user_subscriptions fallback used.", subErr);
        }

        // Match resolved current plan
        const currentMatchedPlan = activePlans.find((p) => isPlanMatch(p.code, activeCode)) || activePlans[0];
        const resolvedPlanName = currentMatchedPlan.name;
        const resolvedInvoiceLimit = currentMatchedPlan.invoiceLimit;
        const resolvedCustomerLimit = currentMatchedPlan.customerLimit;

        // 4. Retrieve secure invoice usage and customer usage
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

        setCurrentPlanCode(activeCode);
        setCurrentPlanName(resolvedPlanName);
        setSubscriptionStatus(subStatus);
        setInvoiceLimit(resolvedInvoiceLimit);
        setCustomerLimit(resolvedCustomerLimit);
        setInvoiceUsage(Number(activeCode === "free" ? usageRow?.lifetime_count ?? 0 : usageRow?.monthly_count ?? 0));
        setCustomerUsage(customerResult.count ?? 0);
      } catch (err) {
        console.error("Error loading plans data:", err);
      }
    }

    initializePlansAndUser();

    return () => {
      cancelled = true;
    };
  }, []);

  const handleAction = (plan: PlanTier) => {
    if (!isAuthenticated) {
      router.push("/register");
      return;
    }
    setSelectedPlanForUpgrade(plan);
  };

  const invoicePercent = invoiceLimit ? Math.min((invoiceUsage / invoiceLimit) * 100, 100) : 0;
  const customerPercent = customerLimit ? Math.min((customerUsage / customerLimit) * 100, 100) : 0;

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-black text-zinc-900 dark:text-zinc-100">
      {/* Navigation Header */}
      <nav className="bg-white dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between h-16 items-center">
            <div className="flex items-center gap-3">
              <Link href={isAuthenticated ? "/dashboard" : "/"} className="flex items-center gap-2.5">
                <div className="w-8 h-8 bg-blue-600 rounded-lg flex items-center justify-center text-white font-bold shadow-md shadow-blue-500/20">
                  VI
                </div>
                <span className="text-xl font-bold tracking-tight text-zinc-900 dark:text-white">
                  Vafana Invoice
                </span>
              </Link>
            </div>

            <div className="flex items-center gap-2 sm:gap-4">
              {isAuthenticated ? (
                <>
                  <Link
                    href="/dashboard"
                    className="px-3 py-2 text-sm font-medium text-zinc-600 dark:text-zinc-300 hover:text-blue-600 dark:hover:text-blue-400 whitespace-nowrap transition-colors"
                  >
                    Dashboard
                  </Link>
                  <Link
                    href="/customers"
                    className="px-3 py-2 text-sm font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap transition-colors"
                  >
                    Customers
                  </Link>
                  <Link
                    href="/company-profile"
                    className="px-3 py-2 text-sm font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap transition-colors"
                  >
                    Company Profile
                  </Link>
                  <div className="w-9 h-9 bg-blue-100 dark:bg-blue-900/60 rounded-full flex items-center justify-center text-blue-600 dark:text-blue-400 font-bold text-sm shrink-0">
                    {userEmail?.charAt(0).toUpperCase() || "U"}
                  </div>
                </>
              ) : (
                <>
                  <Link
                    href="/login"
                    className="px-4 py-2 text-sm font-medium text-zinc-600 dark:text-zinc-300 hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
                  >
                    Log In
                  </Link>
                  <Link
                    href="/register"
                    className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg transition-colors shadow-md shadow-blue-500/20"
                  >
                    Get Started
                  </Link>
                </>
              )}
            </div>
          </div>
        </div>
      </nav>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
        {/* Header Title */}
        <div className="text-center max-w-3xl mx-auto mb-10">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 text-xs font-semibold mb-3">
            <span>Plans &amp; Subscription</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-zinc-900 dark:text-white mb-3">
            Predictable plans for growing businesses
          </h1>
          <p className="text-base sm:text-lg text-zinc-600 dark:text-zinc-400">
            Choose the plan that fits your invoicing volume. Simple, transparent pricing with no hidden fees.
          </p>
        </div>

        {/* Current Plan & Usage Summary Card (Shown to Authenticated Users) */}
        {isAuthenticated && (
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-lg p-6 sm:p-8 mb-12">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-zinc-100 dark:border-zinc-800">
              <div>
                <div className="flex items-center gap-3">
                  <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                    Your Subscription
                  </span>
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                    {subscriptionStatus === "active" ? "Active" : subscriptionStatus}
                  </span>
                </div>
                <h2 className="text-2xl font-bold text-zinc-900 dark:text-white mt-1">
                  {currentPlanName} Plan
                </h2>
              </div>
              <div className="flex items-center gap-3">
                <Link
                  href="/dashboard"
                  className="px-4 py-2 border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-700 text-sm font-medium rounded-lg transition-colors"
                >
                  Back to Dashboard
                </Link>
              </div>
            </div>

            {/* Usage Gauges */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-6">
              <div className="bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200/80 dark:border-zinc-700/60 rounded-xl p-5">
                <div className="flex justify-between items-center mb-2">
                  <span className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
                    Monthly Invoices
                  </span>
                  <span className="text-sm font-semibold text-zinc-900 dark:text-white">
                    {invoiceUsage} / {invoiceLimit === null ? "Unlimited" : invoiceLimit}
                  </span>
                </div>
                {invoiceLimit !== null ? (
                  <div>
                    <div className="h-2.5 w-full bg-zinc-200 dark:bg-zinc-700 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          invoicePercent >= 90
                            ? "bg-red-500"
                            : invoicePercent >= 70
                            ? "bg-amber-500"
                            : "bg-blue-600"
                        }`}
                        style={{ width: `${invoicePercent}%` }}
                      />
                    </div>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-2">
                      {invoiceLimit - invoiceUsage > 0
                        ? `${invoiceLimit - invoiceUsage} invoices remaining ${currentPlanCode === "free" ? "for your lifetime allowance" : "this billing cycle"}`
                        : currentPlanCode === "free" ? "Lifetime invoice limit reached" : "Monthly invoice limit reached"}
                    </p>
                  </div>
                ) : (
                  <p className="text-xs text-emerald-600 dark:text-emerald-400 font-medium mt-1">
                    Unlimited invoices enabled on your plan
                  </p>
                )}
              </div>

              <div className="bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200/80 dark:border-zinc-700/60 rounded-xl p-5">
                <div className="flex justify-between items-center mb-2">
                  <span className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
                    Saved Customers
                  </span>
                  <span className="text-sm font-semibold text-zinc-900 dark:text-white">
                    {customerUsage} / {customerLimit === null ? "Unlimited" : customerLimit}
                  </span>
                </div>
                {customerLimit !== null ? (
                  <div>
                    <div className="h-2.5 w-full bg-zinc-200 dark:bg-zinc-700 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          customerPercent >= 90
                            ? "bg-red-500"
                            : customerPercent >= 70
                            ? "bg-amber-500"
                            : "bg-emerald-600"
                        }`}
                        style={{ width: `${customerPercent}%` }}
                      />
                    </div>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-2">
                      {customerLimit - customerUsage > 0
                        ? `${customerLimit - customerUsage} customer slots available`
                        : "Customer capacity reached"}
                    </p>
                  </div>
                ) : (
                  <p className="text-xs text-emerald-600 dark:text-emerald-400 font-medium mt-1">
                    Unlimited customer directory enabled on your plan
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Billing Cycle Selector */}
        <div className="flex justify-center mb-8">
          <div className="inline-flex rounded-xl border border-zinc-200 dark:border-zinc-700 p-1 bg-zinc-100 dark:bg-zinc-800">
            <button
              type="button"
              onClick={() => setBillingCycle("monthly")}
              className={`px-5 py-2 rounded-lg text-sm font-semibold transition ${
                billingCycle === "monthly"
                  ? "bg-white dark:bg-zinc-700 text-zinc-900 dark:text-white shadow"
                  : "text-zinc-500 dark:text-zinc-400"
              }`}
            >
              Monthly
            </button>
            <button
              type="button"
              onClick={() => setBillingCycle("yearly")}
              className={`px-5 py-2 rounded-lg text-sm font-semibold transition ${
                billingCycle === "yearly"
                  ? "bg-white dark:bg-zinc-700 text-zinc-900 dark:text-white shadow"
                  : "text-zinc-500 dark:text-zinc-400"
              }`}
            >
              Yearly <span className="text-green-600 dark:text-green-400">· Save 2 months</span>
            </button>
          </div>
        </div>

        {/* Plan Comparison Grid (ALWAYS RENDERS ALL THREE PLANS) */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-stretch mb-16">
          {plans.map((plan) => {
            const isCurrent = isAuthenticated && isPlanMatch(plan.code, currentPlanCode);

            return (
              <div
                key={plan.code}
                className={`flex flex-col justify-between rounded-2xl p-8 transition-all ${
                  isCurrent
                    ? "bg-white dark:bg-zinc-900 border-2 border-blue-600 shadow-xl shadow-blue-500/10 relative"
                    : plan.popular
                    ? "bg-white dark:bg-zinc-900 border-2 border-zinc-300 dark:border-zinc-700 shadow-lg relative"
                    : "bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow"
                }`}
              >
                {/* Badges */}
                <div className="mb-4 min-h-7">
                  {isCurrent && (
                    <span className="inline-block px-3 py-1 text-xs font-semibold uppercase tracking-wider text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-900/40 rounded-full border border-blue-200 dark:border-blue-800">
                      Current Plan
                    </span>
                  )}
                  {!isCurrent && plan.popular && (
                    <span className="inline-block px-3 py-1 text-xs font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-900/40 rounded-full border border-amber-200 dark:border-amber-800">
                      Most Popular
                    </span>
                  )}
                </div>

                <div>
                  <h3 className="text-2xl font-bold text-zinc-900 dark:text-white">
                    {plan.name}
                  </h3>
                  <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-2 min-h-10">
                    {plan.description}
                  </p>

                  {/* Pricing Display */}
                  <div className="mt-6 mb-6">
                    <span className="text-4xl font-extrabold text-zinc-900 dark:text-white">
                      ${plan.code === "free" ? "0" : billingCycle === "yearly"
                        ? plan.code === "starter" || plan.code === "pro_starter" ? "199.90" : "490"
                        : plan.price.toFixed(2)}
                    </span>
                    <span className="text-sm text-zinc-500 dark:text-zinc-400 ml-1 font-medium">
                      /{plan.code === "free" ? "forever" : billingCycle === "yearly" ? "year" : "month"}
                    </span>
                    {plan.code !== "free" && billingCycle === "yearly" && (
                      <p className="text-xs text-green-600 dark:text-green-400 mt-2">
                        Equivalent to 10 monthly payments
                      </p>
                    )}
                  </div>

                  {/* Feature Checklist */}
                  <div className="border-t border-zinc-100 dark:border-zinc-800 pt-6">
                    <p className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-4">
                      Plan Includes:
                    </p>
                    <ul className="space-y-3">
                      {plan.features.map((feature, idx) => (
                        <li key={idx} className="flex items-start gap-2.5 text-sm text-zinc-700 dark:text-zinc-300">
                          <svg
                            className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5"
                            fill="none"
                            stroke="currentColor"
                            viewBox="0 0 24 24"
                          >
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              strokeWidth={2}
                              d="M5 13l4 4L19 7"
                            />
                          </svg>
                          <span>{feature}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                {/* Call to Action Button */}
                <div className="mt-8 pt-6 border-t border-zinc-100 dark:border-zinc-800">
                  {isCurrent ? (
                    <button
                      type="button"
                      disabled
                      className="w-full py-3 px-4 bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400 font-semibold rounded-xl text-sm cursor-default border border-zinc-200 dark:border-zinc-700"
                    >
                      Your Active Plan
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleAction(plan)}
                      className={`w-full py-3 px-4 rounded-xl text-sm font-semibold transition-all shadow-md ${
                        plan.popular
                          ? "bg-blue-600 hover:bg-blue-700 text-white shadow-blue-500/20 hover:shadow-blue-500/30"
                          : "bg-zinc-900 hover:bg-zinc-800 dark:bg-white dark:hover:bg-zinc-100 text-white dark:text-zinc-900"
                      }`}
                    >
                      {!isAuthenticated
                        ? "Get Started"
                        : plan.price > 0
                        ? `Upgrade to ${plan.name}`
                        : `Switch to ${plan.name}`}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Common Questions / FAQ */}
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-8 max-w-4xl mx-auto shadow-sm">
          <h2 className="text-xl font-bold text-zinc-900 dark:text-white mb-6 text-center">
            Frequently Asked Questions
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-sm">
            <div>
              <h3 className="font-semibold text-zinc-900 dark:text-white mb-1">
                How do monthly invoice limits reset?
              </h3>
              <p className="text-zinc-600 dark:text-zinc-400">
                Free includes 10 invoices total for the lifetime of your account and does not reset. Pro Starter includes 50 invoices per UTC calendar month. Pro Business includes unlimited invoices.
              </p>
            </div>
            <div>
              <h3 className="font-semibold text-zinc-900 dark:text-white mb-1">
                Can I upgrade or downgrade anytime?
              </h3>
              <p className="text-zinc-600 dark:text-zinc-400">
                Yes, you can upgrade your plan at any point as your business scales. When you upgrade, higher invoice and customer capacities become available immediately.
              </p>
            </div>
            <div>
              <h3 className="font-semibold text-zinc-900 dark:text-white mb-1">
                What happens if I exceed my invoice limit?
              </h3>
              <p className="text-zinc-600 dark:text-zinc-400">
                You will be notified to upgrade your plan when creating a new invoice. Existing invoices, customer records, and PDF downloads remain fully accessible.
              </p>
            </div>
            <div>
              <h3 className="font-semibold text-zinc-900 dark:text-white mb-1">
                Are there any hidden transaction fees?
              </h3>
              <p className="text-zinc-600 dark:text-zinc-400">
                No. Vafana Invoice charges only the flat subscription fee for your plan. There are zero transaction fees or commissions on your invoices.
              </p>
            </div>
          </div>
        </div>
      </main>

      {/* Upgrade / Checkout Modal Teaser */}
      {selectedPlanForUpgrade && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl max-w-md w-full p-6 shadow-2xl relative">
            <button
              onClick={() => setSelectedPlanForUpgrade(null)}
              className="absolute top-4 right-4 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 p-1 rounded-lg"
              aria-label="Close"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>

            <div className="w-12 h-12 bg-blue-100 dark:bg-blue-900/50 rounded-xl flex items-center justify-center text-blue-600 dark:text-blue-400 mb-4">
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
              </svg>
            </div>

            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 mb-3">
              <span>Checkout Gateway in Progress</span>
            </div>

            <h3 className="text-xl font-bold text-zinc-900 dark:text-white mb-2">
              Upgrade to {selectedPlanForUpgrade.name}
            </h3>

            <p className="text-sm text-zinc-600 dark:text-zinc-400 mb-4">
              You selected the <strong>{selectedPlanForUpgrade.name}</strong> plan at{" "}
              <strong>${selectedPlanForUpgrade.code === "free" ? "0 forever" : billingCycle === "yearly" ? (selectedPlanForUpgrade.code === "starter" || selectedPlanForUpgrade.code === "pro_starter" ? "$199.90/year" : "$490/year") : `$${selectedPlanForUpgrade.price.toFixed(2)}/month`}</strong>.
            </p>

            <div className="bg-zinc-50 dark:bg-zinc-800/60 rounded-xl p-4 mb-6 border border-zinc-200/60 dark:border-zinc-700/60 text-xs text-zinc-600 dark:text-zinc-300 space-y-2">
              <p>
                <strong>Security Guarantee:</strong> In accordance with our security policy, subscriptions cannot be modified directly from client browsers without verified payment confirmation.
              </p>
              <p>
                Our automated billing gateway integration is scheduled for the next release. No payment will be processed today.
              </p>
            </div>

            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setSelectedPlanForUpgrade(null)}
                className="w-full py-2.5 px-4 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-xl transition-colors shadow-lg shadow-blue-500/20"
              >
                Got It
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}



