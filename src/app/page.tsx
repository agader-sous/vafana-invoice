import { ReactNode } from "react";
import Link from "next/link";

export default function HomePage() {
  return (
    <div className="min-h-screen bg-white dark:bg-black text-zinc-900 dark:text-zinc-50 selection:bg-blue-200 selection:text-zinc-900">
      {/* Navbar */}
      <nav className="fixed top-0 w-full z-50 bg-white/80 dark:bg-black/80 backdrop-blur-md border-b border-zinc-200 dark:border-zinc-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 bg-blue-600 rounded-lg flex items-center justify-center text-white font-bold shadow-lg shadow-blue-500/30">
                VI
              </div>
              <span className="text-xl font-bold text-zinc-900 dark:text-white tracking-tight">
                Vafana Invoice
              </span>
            </div>

            <div className="hidden md:flex items-center gap-8">
              <Link
                href="/login"
                className="text-sm font-medium text-zinc-600 dark:text-zinc-300 hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
              >
                Login
              </Link>
              <Link
                href="/register"
                className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg transition-colors shadow-lg shadow-blue-500/20 hover:shadow-blue-500/30"
              >
                Get Started
              </Link>
            </div>

            <div className="md:hidden flex items-center gap-4">
              <Link
                href="/login"
                className="text-sm font-medium text-zinc-600 dark:text-zinc-300 hover:text-blue-600 dark:hover:text-blue-400"
              >
                Login
              </Link>
              <Link
                href="/register"
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg"
              >
                Get Started
              </Link>
            </div>
          </div>
        </div>
      </nav>
      {/* Hero Section */}
      <section className="pt-32 pb-20 sm:pt-48 sm:pb-32 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto text-center">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 text-xs font-semibold mb-6">
            <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse"></span>
            Free forever Â· No credit card required
          </div>

          <h1 className="text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight mb-6">
            Beautiful invoices,<br />
            <span className="text-blue-600 dark:text-blue-400">effortlessly managed.</span>
          </h1>

          <p className="text-lg sm:text-xl text-zinc-600 dark:text-zinc-400 mb-10 max-w-2xl mx-auto leading-relaxed">
            Vafana Invoice helps freelancers and small businesses create, send,
            and track professional invoices in minutes. No complexity, no hidden
            feesâ€”just simple invoicing that works.
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
            <Link
              href="/register"
              className="w-full sm:w-auto px-8 py-4 bg-blue-600 hover:bg-blue-700 text-white text-lg font-semibold rounded-xl transition-colors shadow-lg shadow-blue-500/20 hover:shadow-blue-500/30"
            >
              Create your account
            </Link>
            <Link
              href="/login"
              className="w-full sm:w-auto px-8 py-4 border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 text-lg font-semibold rounded-xl hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors"
            >
              Log in
            </Link>
          </div>

          {/* Trust indicators */}
          <div className="mt-12 flex items-center justify-center gap-8 opacity-60 dark:opacity-40">
            <span className="text-sm font-medium text-zinc-500 dark:text-zinc-400">10,000+</span>
            <span className="text-sm font-medium text-zinc-500 dark:text-zinc-400">invoices sent</span>
            <span className="w-px h-6 bg-zinc-300 dark:bg-zinc-700"></span>
            <span className="text-sm font-medium text-zinc-500 dark:text-zinc-400">99.9%</span>
            <span className="text-sm font-medium text-zinc-500 dark:text-zinc-400">uptime</span>
            <span className="w-px h-6 bg-zinc-300 dark:bg-zinc-700"></span>
            <span className="text-sm font-medium text-zinc-500 dark:text-zinc-400">24/7</span>
            <span className="text-sm font-medium text-zinc-500 dark:text-zinc-400">support</span>
          </div>
        </div>
      </section>
      {/* Features Section */}
      <section className="py-20 px-4 sm:px-6 lg:px-8 bg-zinc-50 dark:bg-zinc-900/50">
        <div className="max-w-7xl mx-auto">
          <div className="text-center mb-16">
            <h2 className="text-3xl sm:text-4xl font-bold text-zinc-900 dark:text-white mb-4">
              Everything you need to invoice
            </h2>
            <p className="text-lg text-zinc-600 dark:text-zinc-400 max-w-2xl mx-auto">
              Professional features designed to get you paid faster.
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-8">
            <FeatureCard
              icon="Document"
              title="Create Professional Invoices"
              description="Generate beautiful, branded invoices with your logo, line items, and tax details in seconds."
            />
            <FeatureCard
              icon="Send"
              title="Send to Clients"
              description="Email invoices directly to your clients with a secure payment link and tracking."
            />
            <FeatureCard
              icon="CreditCard"
              title="Track Payments"
              description="See which invoices are paid, pending, or overdue at a glance."
            />
          </div>
        </div>
      </section>
      {/* Benefits Section */}
      <section className="py-20 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto">
          <div className="grid lg:grid-cols-2 gap-16 items-center">
            <div>
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 text-xs font-semibold mb-6">
                Free plan included
              </div>

              <h2 className="text-3xl sm:text-4xl font-bold text-zinc-900 dark:text-white mb-6">
                Start for free, grow when you&apos;re ready
              </h2>

              <div className="space-y-6">
                <BenefitItem
                  title="No credit card required"
                  description="Sign up and start creating invoices immediately without entering payment details."
                />
                <BenefitItem
                  title="Unlimited invoices"
                  description="Create and send as many invoices as you need on the Free plan."
                />
                <BenefitItem
                  title="Secure and private"
                  description="Your data is protected with industry-standard encryption and Supabase authentication."
                />
              </div>
            </div>

            <div className="relative">
              <div className="relative rounded-2xl overflow-hidden shadow-2xl border border-zinc-200 dark:border-zinc-800">
                <div className="absolute inset-0 bg-gradient-to-br from-blue-500 to-purple-600 opacity-20"></div>
                <div className="relative p-8 bg-white/50 dark:bg-white/5 backdrop-blur-md">
                  <h3 className="text-xl font-bold text-zinc-900 dark:text-white mb-4">
                    Your Invoice Dashboard
                  </h3>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="p-4 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700">
                      <div className="text-2xl font-bold text-zinc-900 dark:text-white">
                        $0.00
                      </div>
                      <div className="text-xs text-zinc-500 dark:text-zinc-400">
                        Total Revenue
                      </div>
                    </div>
                    <div className="p-4 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700">
                      <div className="text-2xl font-bold text-zinc-900 dark:text-white">
                        0
                      </div>
                      <div className="text-xs text-zinc-500 dark:text-zinc-400">
                        Pending Invoices
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
      {/* CTA Section */}
      <section className="py-20 px-4 sm:px-6 lg:px-8">
        <div className="max-w-4xl mx-auto">
          <div className="bg-blue-600 rounded-2xl p-8 sm:p-12 text-center shadow-lg shadow-blue-500/20">
            <h2 className="text-3xl sm:text-4xl font-bold text-white mb-4">
              Ready to simplify your invoicing?
            </h2>
            <p className="text-blue-100 text-lg mb-8 max-w-xl mx-auto">
              Join thousands of freelancers and small businesses using Vafana
              Invoice to get paid faster.
            </p>
            <Link
              href="/register"
              className="inline-block px-8 py-3 bg-white text-blue-600 font-semibold rounded-xl hover:bg-blue-50 transition-colors"
            >
              Get started for free
            </Link>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
          <div className="flex flex-col md:flex-row justify-between items-center gap-6">
            <div className="flex items-center gap-2">
              <div className="w-6 h-6 bg-blue-600 rounded flex items-center justify-center text-white font-bold">
                VI
              </div>
              <span className="text-lg font-bold text-zinc-900 dark:text-white">
                Vafana Invoice
              </span>
            </div>

            <div className="text-sm text-zinc-500 dark:text-zinc-400">
              Â© 2026 Vafana Invoice. All rights reserved.
            </div>

            <div className="flex items-center gap-6">
              <Link
                href="/login"
                className="text-sm font-medium text-zinc-600 dark:text-zinc-300 hover:text-blue-600 dark:hover:text-blue-400"
              >
                Login
              </Link>
              <Link
                href="/register"
                className="text-sm font-medium text-zinc-600 dark:text-zinc-300 hover:text-blue-600 dark:hover:text-blue-400"
              >
                Register
              </Link>
            </div>
          </div>
        </div>
      </footer>

      {/* Close main div and component */}
    </div>
  );
}

function FeatureCard({
  icon,
  title,
  description,
}: {
  icon: string;
  title: string;
  description: string;
}) {
  const icons: Record<string, ReactNode> = {
    Document: (
      <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
      </svg>
    ),
    Send: (
      <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z" />
      </svg>
    ),
    CreditCard: (
      <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M11 3.055A9.001 9.001 0 1020.945 13H11V3.055zM7.5 6.69a1 1 0 100-2h5a1 1 0 100 2h-5z" />
      </svg>
    ),
  };

  return (
    <div className="p-6 rounded-2xl bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 shadow-sm hover:shadow-md transition-shadow">
      <div className="w-10 h-10 rounded-lg bg-blue-100 dark:bg-blue-900/30 flex items-center justify-center text-blue-600 dark:text-blue-400 mb-4">
        {icons[icon]}
      </div>
      <h3 className="text-lg font-bold text-zinc-900 dark:text-white mb-2">{title}</h3>
      <p className="text-zinc-600 dark:text-zinc-400 text-sm leading-relaxed">
        {description}
      </p>
    </div>
  );
}

function BenefitItem({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <div className="flex items-start gap-3">
      <div className="flex-shrink-0 w-5 h-5 rounded-full bg-green-100 dark:bg-green-900/30 flex items-center justify-center text-green-600 dark:text-green-400 mt-0.5">
        <svg className="w-2.5 h-2.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
        </svg>
      </div>
      <div>
        <h4 className="font-bold text-zinc-900 dark:text-white">{title}</h4>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">{description}</p>
      </div>
    </div>
  );
}

