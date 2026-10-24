export default function ContactPage() {
  return (
    <main className="min-h-screen bg-white px-6 py-16">
      <div className="max-w-2xl mx-auto">

        <h1 className="text-4xl font-bold mb-6">
          Contact DataAgent X
        </h1>

        <p className="text-gray-700 mb-8 leading-7">
          We&apos;d love to hear from you. Whether you have a question, feedback,
          or want to learn more about DataAgent X, feel free to reach out.
        </p>

        <div className="border rounded-xl p-8 space-y-6">

          <div>
            <h2 className="font-semibold text-lg">Email</h2>

            <a
              href="mailto:hello@dataagentx.app"
              className="text-blue-600 hover:underline"
            >
              hello@dataagentx.app
            </a>
          </div>

          <div>
            <h2 className="font-semibold text-lg">Website</h2>

            <a
              href="https://www.dataagentx.app"
              target="_blank"
              className="text-blue-600 hover:underline"
            >
              www.dataagentx.app
            </a>
          </div>

          <a
            href="mailto:hello@dataagentx.app?subject=DataAgent%20X%20Inquiry"
            className="inline-block bg-black text-white px-6 py-3 rounded-lg hover:opacity-90 transition"
          >
            Send an Email →
          </a>

        </div>

      </div>
    </main>
  );
}