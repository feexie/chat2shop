import Link from "next/link";

// Placeholder. Email magic-link sign-in is built in roadmap task D-04.
export default function LoginPage() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-6 py-16">
      <h1 className="text-2xl font-bold">Sign in</h1>
      <p className="text-gray-600">
        Sign-in is coming soon. You will get a link by email to open your
        dashboard.
      </p>
      <Link href="/" className="text-brand hover:text-brand-dark">
        Back to home
      </Link>
    </main>
  );
}
