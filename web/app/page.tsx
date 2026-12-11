import Link from "next/link";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center gap-8 px-6 py-16">
      <p className="font-heading text-xl font-bold tracking-tight">
        Chat<span className="text-brand">2</span>Shop
      </p>
      <div className="flex flex-col gap-4">
        <h1 className="text-3xl font-bold leading-tight sm:text-4xl">
          Your sales assistant for WhatsApp, Instagram and Facebook
        </h1>
        <p className="max-w-xl text-lg text-gray-600">
          Chat2Shop answers buyers from your real catalogue, holds items, and
          confirms an order only when your payment gateway confirms the money.
        </p>
      </div>
      <div>
        <Link
          href="/login"
          className="inline-block rounded-xl bg-brand px-5 py-3.5 font-semibold text-white hover:bg-brand-dark"
        >
          Sign in to your dashboard
        </Link>
      </div>
      <p className="text-sm text-accent">
        Payments settle straight to your own account. Chat2Shop never holds
        your money.
      </p>
    </main>
  );
}
