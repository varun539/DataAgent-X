"use client";

export default function Error({
  error,
  reset,
}: {
  error: Error;
  reset: () => void;
}) {

  return (
    <div className="min-h-screen flex items-center justify-center bg-black text-white p-6">

      <div className="max-w-lg w-full border border-white/10 rounded-3xl p-8 bg-white/5">

        <h1 className="text-3xl font-black mb-4">
          Something went wrong
        </h1>

        <p className="text-white/70 mb-6 break-words">
          {error.message}
        </p>

        <button
          onClick={() => reset()}
          className="px-5 py-3 rounded-xl bg-indigo-500 hover:bg-indigo-400 transition-all"
        >
          Try Again
        </button>

      </div>
    </div>
  );
}