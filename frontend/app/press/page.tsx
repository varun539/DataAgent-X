import Link from "next/link";

export default function PressPage() {
  return (
    <main className="min-h-screen bg-white px-6 py-16">
      <div className="max-w-3xl mx-auto">

        <h1 className="text-4xl font-bold mb-8">
          Press & Mentions
        </h1>

        <div className="border rounded-xl p-8 shadow-sm">

          <h2 className="text-2xl font-semibold mb-4">
            Featured on SaaS Browser 🚀
          </h2>

          <p className="text-gray-700 mb-6 leading-7">
            DataAgent X was featured by SaaS Browser in a founder case study
            discussing how customer feedback shaped the product, the journey
            of building an AI-powered analytics platform, and lessons learned
            while finding product-market fit.
          </p>

          <Link
            href="https://saasbrowser.com/en/case-studies/1527765/dataagent-x"
            target="_blank"
            className="inline-block bg-black text-white px-6 py-3 rounded-lg hover:opacity-90 transition"
          >
            Read the Case Study →
          </Link>

        </div>

      </div>
    </main>
  );
}