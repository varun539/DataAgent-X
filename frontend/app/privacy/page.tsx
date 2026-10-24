"use client";

import Link from "next/link";
import { Sparkles } from "lucide-react";

export default function PrivacyPolicy() {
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
          <h1 className="text-4xl font-black text-white mb-4">Privacy Policy</h1>
          <p className="text-slate-400">Last updated: May 29, 2026</p>
        </div>

        <div className="space-y-10 text-slate-300 leading-relaxed">

          <section>
            <h2 className="text-xl font-black text-white mb-4">1. Introduction</h2>
            <p>
              DataAgent X (&quot;we&quot;, &quot;our&quot;, or &quot;us&quot;) is operated by Varun B, an independent developer.
              We are committed to protecting your personal information and your right to privacy.
              This Privacy Policy explains how we collect, use, and protect your data when you use
              our service at <a href="https://dataagentx.app" className="text-indigo-400 hover:underline">dataagentx.app</a>.
            </p>
            <p className="mt-3">
              By using DataAgent X, you agree to the collection and use of information in accordance
              with this policy. If you do not agree, please do not use our service.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-black text-white mb-4">2. Information We Collect</h2>
            <p className="mb-3">We collect the following types of information:</p>

            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-white/[0.03] border border-white/[0.06]">
                <h3 className="font-bold text-white mb-2">Account Information</h3>
                <p className="text-sm">Your email address and name when you sign up via email or Google OAuth.</p>
              </div>
              <div className="p-4 rounded-xl bg-white/[0.03] border border-white/[0.06]">
                <h3 className="font-bold text-white mb-2">Store Data (CSV Uploads)</h3>
                <p className="text-sm">
                  When you upload a CSV file, it may contain customer IDs, order dates, revenue figures,
                  and product information from your Shopify store. This data is processed to generate
                  your analytics report and is stored securely in our database.
                </p>
              </div>
              <div className="p-4 rounded-xl bg-white/[0.03] border border-white/[0.06]">
                <h3 className="font-bold text-white mb-2">Shopify Store Data</h3>
                <p className="text-sm">
                  If you connect your Shopify store, we access your orders, customers, and products
                  via the Shopify API with your explicit permission. We only request read access —
                  we never modify your store data.
                </p>
              </div>
              <div className="p-4 rounded-xl bg-white/[0.03] border border-white/[0.06]">
                <h3 className="font-bold text-white mb-2">Usage Data</h3>
                <p className="text-sm">
                  We collect basic usage information such as number of analyses run, plan type,
                  and feature usage to improve our service.
                </p>
              </div>
              <div className="p-4 rounded-xl bg-white/[0.03] border border-white/[0.06]">
                <h3 className="font-bold text-white mb-2">Payment Information</h3>
                <p className="text-sm">
                  Payments are processed by Lemon Squeezy. We do not store your credit card
                  information. We only receive confirmation of successful payment and your
                  subscription plan.
                </p>
              </div>
            </div>
          </section>

          <section>
            <h2 className="text-xl font-black text-white mb-4">3. How We Use Your Information</h2>
            <ul className="space-y-2 text-sm">
              {[
                "To provide and maintain our analytics service",
                "To generate AI-powered reports from your store data",
                "To send weekly report emails and churn alert notifications (based on your plan)",
                "To process payments and manage your subscription",
                "To improve and optimize our platform",
                "To respond to your support requests",
                "To comply with legal obligations",
              ].map((item, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="text-indigo-400 mt-0.5">→</span>
                  {item}
                </li>
              ))}
            </ul>
          </section>

          <section>
            <h2 className="text-xl font-black text-white mb-4">4. Data Storage & Security</h2>
            <p className="mb-3">
              Your data is stored securely using <strong className="text-white">Supabase</strong>,
              a SOC 2 compliant database platform. We implement industry-standard security measures
              including:
            </p>
            <ul className="space-y-2 text-sm">
              {[
                "Encrypted data transmission (HTTPS/TLS)",
                "Row-level security on all database tables",
                "Encrypted storage at rest",
                "Access tokens stored securely, never exposed publicly",
                "Regular security reviews",
              ].map((item, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="text-emerald-400 mt-0.5">✓</span>
                  {item}
                </li>
              ))}
            </ul>
          </section>

          <section>
            <h2 className="text-xl font-black text-white mb-4">5. Data Sharing</h2>
            <p className="mb-3">
              We do not sell, trade, or rent your personal information to third parties.
              We only share data with the following trusted service providers:
            </p>
            <ul className="space-y-2 text-sm">
              {[
                "Supabase — database and authentication",
                "OpenAI — AI analysis and insights generation (store data is sent to generate reports)",
                "Lemon Squeezy — payment processing",
                "Resend — email delivery service",
                "Vercel — frontend hosting",
                "Render — backend hosting",
              ].map((item, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="text-slate-500 mt-0.5">•</span>
                  {item}
                </li>
              ))}
            </ul>
            <p className="mt-3 text-sm">
              All third-party providers are bound by their own privacy policies and data processing agreements.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-black text-white mb-4">6. Data Retention</h2>
            <p>
              We retain your data for as long as your account is active. If you cancel your account,
              we will delete your personal data within 30 days upon request. Analytics reports
              generated from your store data may be retained for up to 90 days after account closure.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-black text-white mb-4">7. Your Rights</h2>
            <p className="mb-3">You have the right to:</p>
            <ul className="space-y-2 text-sm">
              {[
                "Access the personal data we hold about you",
                "Request correction of inaccurate data",
                "Request deletion of your data",
                "Export your data in a portable format",
                "Opt out of marketing emails at any time",
                "Withdraw consent for data processing",
              ].map((item, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="text-indigo-400 mt-0.5">→</span>
                  {item}
                </li>
              ))}
            </ul>
            <p className="mt-3 text-sm">
              To exercise any of these rights, email us at{" "}
              <a href="mailto:hello@dataagentx.app" className="text-indigo-400 hover:underline">
                hello@dataagentx.app
              </a>
            </p>
          </section>

          <section>
            <h2 className="text-xl font-black text-white mb-4">8. Cookies</h2>
            <p>
              We use minimal cookies necessary for authentication and session management.
              We do not use advertising or tracking cookies. You can disable cookies in your
              browser settings, but this may affect your ability to use our service.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-black text-white mb-4">9. Children&apos;s Privacy</h2>
            <p>
              DataAgent X is not intended for use by anyone under the age of 18.
              We do not knowingly collect personal information from children.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-black text-white mb-4">10. Changes to This Policy</h2>
            <p>
              We may update this Privacy Policy from time to time. We will notify you of any
              changes by posting the new policy on this page and updating the &quot;Last updated&quot; date.
              Continued use of our service after changes constitutes acceptance of the new policy.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-black text-white mb-4">11. Contact Us</h2>
            <p>If you have any questions about this Privacy Policy, please contact us:</p>
            <div className="mt-4 p-4 rounded-xl bg-white/[0.03] border border-white/[0.06]">
              <p className="text-sm"><strong className="text-white">DataAgent X</strong></p>
              <p className="text-sm mt-1">Email: <a href="mailto:hello@dataagentx.app" className="text-indigo-400 hover:underline">hello@dataagentx.app</a></p>
              <p className="text-sm mt-1">Website: <a href="https://dataagentx.app" className="text-indigo-400 hover:underline">dataagentx.app</a></p>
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
