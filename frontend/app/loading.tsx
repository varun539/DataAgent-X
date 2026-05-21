export default function Loading() {

  return (

    <div className="min-h-screen bg-black p-8">

      <div className="animate-pulse space-y-6">

        <div className="h-12 bg-white/10 rounded-2xl" />

        <div className="grid grid-cols-1 md:grid-cols-4 gap-6">

          {[...Array(4)].map((_, i) => (

            <div
              key={i}
              className="h-40 bg-white/10 rounded-3xl"
            />

          ))}

        </div>

      </div>

    </div>
  );
}