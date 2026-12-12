"use client";

import { useActionState } from "react";
import { Field, FormMessage, SubmitButton, inputClass } from "@/components/form";
import { sendMagicLink, type LoginState } from "./actions";

const initialState: LoginState = { status: "idle" };

export function LoginForm({ next }: { next: string }) {
  const [state, formAction] = useActionState(sendMagicLink, initialState);

  if (state.status === "sent") {
    return (
      <FormMessage tone="info">
        Check your email. We sent a sign-in link to <strong>{state.email}</strong>. Open it on
        this device to go to your dashboard.
      </FormMessage>
    );
  }

  const error = state.status === "error" ? state.message : undefined;
  return (
    <form action={formAction} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="next" value={next} />
      <Field id="email" label="Email address" error={error}>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          required
          defaultValue={state.status === "error" ? state.email : ""}
          placeholder="you@example.com"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "email-error" : undefined}
          className={inputClass}
        />
      </Field>
      <SubmitButton pending="Sending link…">Email me a sign-in link</SubmitButton>
    </form>
  );
}
