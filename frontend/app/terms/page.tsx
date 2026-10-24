"use client";

import Link from "next/link";
import { Sparkles } from "lucide-react";

export default function TermsOfService() {
  return (
    <div className="min-h-screen bg-[#050507] text-white">
      {/* Nav */}
      <nav className="flex items-center justify-between px-6 md:px-8 py-6 max-w-4xl mx-auto border-b border-white/[0.06]">
        <Link href="/" className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center">
            <Sparkles size={16} />
          </div>
          <span className="font-black text-lg">
            DATAAGENT <span className="text-indigo-500">X</span>
          </span>
        </Link>
        <Link href="/" className="text-sm text-slate-400 hover:text-white transition-colors">
          ← Back to Home
        </Link>
      </nav>

      {/* Content */}
      <main className="max-w-4xl mx-auto px-6 md:px-8 py-16">
        <div className="mb-12">
          <p className="text-indigo-400 text-xs font-bold uppercase tracking-widest mb-3">Legal</p>
          <h1 className="text-4xl font-black text-white mb-4">Terms of Service</h1>
          <p className="text-slate-400">Last updated: May 29, 2026</p>
        </div>

        <div className="space-y-10 text-slate-300 leading-relaxed">

          <section>
            <h2 className="text-xl font-black text-white mb-4">1. Acceptance of Terms</h2>
            <p>
              By accessing or using DataAgent X (&quot;the Service&quot;) at{" "}
              <a href="https://dataagentx.app" className="text-indigo-400 hover:underline">dataagentx.app</a>,
              you agree to be bound by these Terms of Service. If you do not agree to these terms,
              please do not use the Service.
            </p>
            <p className="mt-3">
              DataAgent X is operated by Varun B (&quot;we&quot;, &quot;us&quot;, or &quot;our&quot;). We reserve the right
              to update these terms at any time. Continued use of the Service after changes
              constitutes your acceptance.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-black text-white mb-4">2. Description of Service</h2>
            <p className="mb-3">
              DataAgent X is an AI-powered analytics platform for Shopify store owners that provides:
            </p>
            <ul className="space-y-2 text-sm">
              {[
                "Revenue forecasting and trend analysis",
                "Customer churn detection and risk scoring",
                "VIP customer identification",
                "Money leak detection",
                "AI-powered business insights and recommendations",
                "Shopify store data synchronization (Pro plan)",
                "Weekly email digests and daily churn alerts (paid plans)",
                "PDF report generation (paid plans)",
              ].map((item, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="text-indigo-400 mt-0.5">→</span>
                  {item}
                </li>
              ))}
            </ul>
          </section>

          <section>
            <h2 className="text-xl font-black text-white mb-4">3. Account Registration</h2>
            <p className="mb-3">To use DataAgent X, you must:</p>
            <ul className="space-y-2 text-sm">
              {[
                "Be at least 18 years of age",
                "Provide a valid email address",
                "Maintain the security of your account credentials",
                "Notify us immediately of any unauthorized account access",
                "Not share your account with others",
              ].map((item, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="text-slate-500 mt-0.5">•</span>
                  {item}
                </li>
              ))}
            </ul>
            <p className="mt-3 text-sm">
              You are responsible for all activity that occurs under your account.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-black text-white mb-4">4. Subscription Plans & Payments</h2>

            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-white/[0.03] border border-white/[0.06]">
                <h3 className="font-bold text-white mb-2">Free Plan — $0/month</h3>
                <p className="text-sm">3 analyses total, CSV upload only, basic insights. No credit card required.</p>
              </div>
              <div className="p-4 rounded-xl bg-white/[0.03] border border-white/[0.06]">
                <h3 className="font-bold text-white mb-2">Starter Plan — $29/month</h3>
                <p className="text-sm">10 analyses per month, full feature access excluding Shopify auto-sync.</p>
              </div>
              <div className="p-4 rounded-xl bg-white/[0.03] border border-white/[0.06]">
                <h3 className="font-bold text-white mb-2">Pro Plan — $49/month</h3>
                <p className="text-sm">Unlimited analyses, Shopify auto-sync, daily churn alerts, all features.</p>
              </div>
            </div>

            <div className="mt-6 space-y-3 text-sm">
              <p>• Payments are processed securely by <strong className="text-white">Lemon Squeezy</strong></p>
              <p>• Subscriptions are billed monthly and renew automatically</p>
              <p>• You can cancel your subscription at any time from your account</p>
              <p>• Cancellation takes effect at the end of the current billing period</p>
              <p>• We do not offer refunds for partial months of service</p>
              <p>• Prices may change with 30 days notice to existing subscribers</p>
            </div>
          </section>

          <section>
            <h2 className="text-xl font-black text-white mb-4">5. Acceptable Use</h2>
            <p className="mb-3">You agree NOT to:</p>
            <ul className="space-y-2 text-sm">
              {[
                "Upload malicious files or attempt to compromise our systems",
                "Use the service for any illegal or unauthorized purpose",
                "Attempt to reverse engineer or copy our platform",
                "Share your account credentials with third parties",
                "Upload data you do not have the right to process",
                "Attempt to bypass usage limits or access restrictions",
                "Use automated scripts to abuse the service",
                "Resell or redistribute our service without permission",
              ].map((item, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="text-red-400 mt-0.5">✗</span>
                  {item}
                </li>
              ))}
            </ul>
          </section>

          <section>
            <h2 className="text-xl font-black text-white mb-4">6. Your Data & Shopify Integration</h2>
            <p className="mb-3">When you upload CSV files or connect your Shopify store:</p>
            <ul className="space-y-2 text-sm">
              {[
                "You represent that you have the legal right to process this data",
                "You are responsible for obtaining consent from your customers where required",
                "We process your data only to provide the analytics service",
                "We do not sell or share your store data with third parties",
                "You can request deletion of all your data at any time",
              ].map((item, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="text-emerald-400 mt-0.5">✓</span>
                  {item}
                </li>
              ))}
            </ul>
          </section>

          <section>
            <h2 className="text-xl font-black text-white mb-4">7. Intellectual Property</h2>
            <p>
              DataAgent X and all its components, including but not limited to software, algorithms,
              AI models, user interface design, and brand assets, are the intellectual property of
              Varun B. You may not copy, reproduce, or create derivative works without explicit
              written permission.
            </p>
            <p className="mt-3">
              You retain ownership of all data you upload to our platform. By using our service,
              you grant us a limited license to process your data solely for the purpose of
              providing the analytics service.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-black text-white mb-4">8. Disclaimer of Warranties</h2>
            <p className="mb-3">
              DataAgent X is provided &quot;as is&quot; without warranties of any kind. We do not guarantee:
            </p>
            <ul className="space-y-2 text-sm">
              {[
                "100% uptime or uninterrupted service availability",
                "Accuracy of AI-generated forecasts or predictions",
                "That the service will meet all your specific requirements",
                "That all errors will be corrected immediately",
              ].map((item, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="text-slate-500 mt-0.5">•</span>
                  {item}
                </li>
              ))}
            </ul>
            <p className="mt-3 text-sm">
              AI-generated insights are for informational purposes only and should not be the
              sole basis for business decisions. Always consult with qualified professionals
              for major business decisions.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-black text-white mb-4">9. Limitation of Liability</h2>
            <p>
              To the maximum extent permitted by law, DataAgent X and its operators shall not be
              liable for any indirect, incidental, special, or consequential damages arising from
              your use of the service, including but not limited to loss of revenue, data, or
              business opportunities.
            </p>
            <p className="mt-3">
              Our total liability to you for any claims arising from use of the service shall not
              exceed the amount you paid us in the 3 months preceding the claim.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-black text-white mb-4">10. Termination</h2>
            <p className="mb-3">We reserve the right to suspend or terminate your account if you:</p>
            <ul className="space-y-2 text-sm">
              {[
                "Violate these Terms of Service",
                "Engage in fraudulent or abusive behavior",
                "Fail to pay subscription fees",
                "Use the service in a way that harms other users or our platform",
              ].map((item, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="text-slate-500 mt-0.5">•</span>
                  {item}
                </li>
              ))}
            </ul>
            <p className="mt-3 text-sm">
              You may cancel your account at any time by emailing{" "}
              <a href="mailto:hello@dataagentx.app" className="text-indigo-400 hover:underline">
                hello@dataagentx.app
              </a>
            </p>
          </section>

          <section>
            <h2 className="text-xl font-black text-white mb-4">11. Governing Law</h2>
            <p>
              These Terms shall be governed by and construed in accordance with the laws of India.
              Any disputes arising from these terms shall be subject to the exclusive jurisdiction
              of the courts of Kerala, India.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-black text-white mb-4">12. Contact</h2>
            <p>For any questions about these Terms of Service:</p>
            <div className="mt-4 p-4 rounded-xl bg-white/[0.03] border border-white/[0.06]">
              <p className="text-sm"><strong className="text-white">DataAgent X</strong></p>
              <p className="text-sm mt-1">
                Email:{" "}
                <a href="mailto:hello@dataagentx.app" className="text-indigo-400 hover:underline">
                  hello@dataagentx.app
                </a>
              </p>
              <p className="text-sm mt-1">
                Website:{" "}
                <a href="https://dataagentx.app" className="text-indigo-400 hover:underline">
                  dataagentx.app
                </a>
              </p>
            </div>
          </section>

        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-white/[0.06] px-6 md:px-8 py-8 max-w-4xl mx-auto mt-16">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-600">
          <p>© {new Date().getFullYear()} DataAgent X. All rights reserved.</p>
          <div className="flex gap-6">
            <Link href="/privacy" className="hover:text-slate-400 transition-colors">Privacy Policy</Link>
            <Link href="/terms" className="hover:text-slate-400 transition-colors">Terms of Service</Link>
            <a href="mailto:hello@dataagentx.app" className="hover:text-slate-400 transition-colors">Contact</a>
          </div>
        </div>
      </footer>
    </div>
  );
}
