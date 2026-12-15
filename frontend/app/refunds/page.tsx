import Link from "next/link";

export default function RefundsPage() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-16 text-white">
      <h1 className="text-3xl font-bold text-white mb-2">Refund Policy</h1>
      <p className="text-sm text-slate-300 mb-8">Last updated: December 2026</p>
      <div className="space-y-5 text-slate-100 leading-relaxed">
        <p>
          <strong className="text-white">DataAgent X</strong> (operated by Varun B) provides a 7-day free trial on new accounts so you can evaluate the platform with your store data before any subscription charge occurs.
        </p>
        <p>
          <strong className="text-white">Subscription Cancellations:</strong> You may cancel your monthly Starter ($29/month) or Pro ($49/month) subscription at any time from your billing portal. Canceling stops future recurring renewals while keeping your workspace active through the end of the current paid billing cycle.
        </p>
        <p>
          <strong className="text-white">Refund Eligibility:</strong> Because every plan includes a free trial prior to billing, recurring subscription charges are generally non-refundable once a billing cycle begins. However, if you experience a duplicate charge, billing error, or unresolved technical defect that prevents core platform usage, contact us within 14 days of the transaction at <strong className="text-white">hello@dataagentx.app</strong> for a full refund review.
        </p>
        <p className="pt-4 text-sm text-slate-300">
          See also our <Link href="/terms" className="text-white underline hover:text-slate-200">Terms of Service</Link> and <Link href="/privacy" className="text-white underline hover:text-slate-200">Privacy Policy</Link>.
        </p>
      </div>
    </main>
  );
}
