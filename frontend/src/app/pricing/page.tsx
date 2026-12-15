import Link from "next/link";

export default function PricingPage() {
  return (
    <main className="mx-auto max-w-5xl px-6 py-16 text-slate-900">
      <div className="text-center mb-12">
        <h1 className="text-4xl font-bold mb-3">Simple, Transparent Pricing</h1>
        <p className="text-slate-600">Start with a 7-day free trial. Cancel anytime with one click.</p>
      </div>
      <div className="grid md:grid-cols-2 gap-8 max-w-4xl mx-auto">
        <div className="rounded-2xl border border-slate-200 p-8 shadow-sm">
          <h2 className="text-xl font-semibold">Starter</h2>
          <p className="text-3xl font-bold mt-2">$29 <span className="text-sm font-normal text-slate-500">/ month</span></p>
          <p className="text-sm text-slate-600 mt-2">Essential revenue & customer intelligence for growing stores.</p>
          <ul className="mt-6 space-y-2 text-sm text-slate-700">
            <li>• Automated customer segmentation & VIP tracking</li>
            <li>• Churn risk scoring & retention alerts</li>
            <li>• Revenue forecasting & net profit waterfall</li>
            <li>• Downloadable executive PDF reports</li>
          </ul>
          <Link href="/login" className="mt-8 block w-full rounded-lg bg-slate-900 py-2.5 text-center text-sm font-medium text-white">
            Start 7-Day Free Trial
          </Link>
        </div>
        <div className="rounded-2xl border-2 border-slate-900 p-8 shadow-md">
          <h2 className="text-xl font-semibold">Pro</h2>
          <p className="text-3xl font-bold mt-2">$49 <span className="text-sm font-normal text-slate-500">/ month</span></p>
          <p className="text-sm text-slate-600 mt-2">Full AI Copilot & real-time Shopify sync for scaling brands.</p>
          <ul className="mt-6 space-y-2 text-sm text-slate-700">
            <li>• Everything in Starter</li>
            <li>• Conversational AI Business Intelligence Copilot</li>
            <li>• Automated daily Shopify store synchronization</li>
            <li>• Priority support & multi-cohort exports</li>
          </ul>
          <Link href="/login" className="mt-8 block w-full rounded-lg bg-slate-900 py-2.5 text-center text-sm font-medium text-white">
            Start 7-Day Free Trial
          </Link>
        </div>
      </div>
      <footer className="mt-16 border-t pt-6 flex justify-center gap-6 text-sm text-slate-500">
        <Link href="/pricing" className="hover:underline">Pricing</Link>
        <Link href="/terms" className="hover:underline">Terms of Service</Link>
        <Link href="/privacy" className="hover:underline">Privacy Policy</Link>
        <Link href="/refunds" className="hover:underline">Refund Policy</Link>
      </footer>
    </main>
  );
}
