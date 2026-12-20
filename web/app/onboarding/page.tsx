import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Wordmark } from "@/components/wordmark";
import { getVendor, requireUserId } from "@/lib/auth";
import { OnboardingForm } from "./onboarding-form";

export default function OnboardingPage() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-6 px-6 py-10">
      <Wordmark />
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-bold">Set up your shop</h1>
        <p className="text-gray-600">A few quick details, then you can add your products.</p>
      </div>
      <div className="rounded-2xl border border-line bg-white p-5">
        <Suspense fallback={<p className="text-sm text-gray-500">Loading…</p>}>
          <OnboardingGate />
        </Suspense>
      </div>
    </main>
  );
}

async function OnboardingGate() {
  await requireUserId();
  if (await getVendor()) redirect("/dashboard");
  return <OnboardingForm />;
}
