import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Wordmark } from "@/components/wordmark";
import { FormMessage } from "@/components/form";
import { getUserId } from "@/lib/auth";
import { safeNextPath } from "@/lib/routes";
import { LoginForm } from "./login-form";

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-6 py-16">
      <Wordmark />
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-bold">Sign in</h1>
        <p className="text-gray-600">
          Enter the email you were invited with and we will send you a link. No password
          needed.
        </p>
      </div>
      <div className="rounded-2xl border border-line bg-white p-5">
        <Suspense fallback={<p className="text-sm text-gray-500">Loading…</p>}>
          <LoginBody searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}

const MESSAGES: Record<string, { tone: "error" | "info"; text: string }> = {
  link: {
    tone: "error",
    text: "That sign-in link has expired or was already used. Send yourself a new one.",
  },
  signed_out: { tone: "info", text: "You are signed out." },
};

async function LoginBody({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const params = await searchParams;
  const first = (value: string | string[] | undefined) =>
    Array.isArray(value) ? value[0] : value;
  const next = safeNextPath(first(params.next));

  // Already signed in: go straight on.
  if (await getUserId()) redirect(next);

  const message = MESSAGES[first(params.error) ?? ""] ?? MESSAGES[first(params.status) ?? ""];
  return (
    <div className="flex flex-col gap-4">
      {message && <FormMessage tone={message.tone}>{message.text}</FormMessage>}
      <LoginForm next={next} />
    </div>
  );
}
