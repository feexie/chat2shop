"use client";

import { useActionState } from "react";
import { IndustryPicker } from "@/components/industry-picker";
import { Field, FormMessage, SubmitButton, inputClass } from "@/components/form";
import {
  CONSENT_CHECKBOX_LABEL,
  CONSENT_NOTICE_POINTS,
  CONSENT_NOTICE_TITLE,
} from "@/lib/consent";
import { completeOnboarding, type OnboardingState } from "./actions";

const initialState: OnboardingState = {
  errors: {},
  values: { businessName: "", whatsapp: "", city: "", industry: "", consent: false },
};

function describedBy(id: string, error: string | undefined, hasHint = false) {
  if (error) return `${id}-error`;
  return hasHint ? `${id}-hint` : undefined;
}

export function OnboardingForm() {
  // The form remounts after every submission (key), so React's reset after an
  // action cannot clear the chosen industry. Same pattern as Settings.
  const [state, formAction] = useActionState<OnboardingState & { submission: number }, FormData>(
    async (prev, formData) => ({ ...(await completeOnboarding(prev, formData)), submission: prev.submission + 1 }),
    { ...initialState, submission: 0 },
  );
  const { errors, values } = state;

  return (
    <form key={state.submission} action={formAction} className="flex flex-col gap-5" noValidate>
      {state.formError && <FormMessage tone="error">{state.formError}</FormMessage>}

      <Field id="businessName" label="Business name" error={errors.businessName}>
        <input
          id="businessName"
          name="businessName"
          autoComplete="organization"
          required
          maxLength={80}
          defaultValue={values.businessName}
          placeholder="Amaka Couture"
          aria-invalid={errors.businessName ? true : undefined}
          aria-describedby={describedBy("businessName", errors.businessName)}
          className={inputClass}
        />
      </Field>

      <Field
        id="whatsapp"
        label="WhatsApp number"
        hint="The number buyers message you on, for example 0803 123 4567."
        error={errors.whatsapp}
      >
        <input
          id="whatsapp"
          name="whatsapp"
          type="tel"
          autoComplete="tel"
          inputMode="tel"
          required
          defaultValue={values.whatsapp}
          placeholder="0803 123 4567"
          aria-invalid={errors.whatsapp ? true : undefined}
          aria-describedby={describedBy("whatsapp", errors.whatsapp, true)}
          className={inputClass}
        />
      </Field>

      <Field id="city" label="City" error={errors.city}>
        <input
          id="city"
          name="city"
          autoComplete="address-level2"
          required
          maxLength={60}
          defaultValue={values.city}
          placeholder="Abuja"
          aria-invalid={errors.city ? true : undefined}
          aria-describedby={describedBy("city", errors.city)}
          className={inputClass}
        />
      </Field>

      <IndustryPicker
        legend="What do you sell?"
        hint="Sets up the product form for you. You can change it later in Settings."
        value={values.industry}
        error={errors.industry}
      />

      <section className="flex flex-col gap-3 rounded-xl border border-line bg-cream p-4">
        <h2 className="text-base font-bold">{CONSENT_NOTICE_TITLE}</h2>
        <ul className="list-disc space-y-1.5 pl-5 text-sm text-gray-700">
          {CONSENT_NOTICE_POINTS.map((point) => (
            <li key={point}>{point}</li>
          ))}
        </ul>
        <label className="flex items-start gap-3 text-sm font-medium">
          <input
            type="checkbox"
            name="consent"
            defaultChecked={values.consent}
            aria-invalid={errors.consent ? true : undefined}
            aria-describedby={errors.consent ? "consent-error" : undefined}
            className="mt-0.5 size-5 shrink-0 accent-brand"
          />
          <span>{CONSENT_CHECKBOX_LABEL}</span>
        </label>
        {errors.consent && (
          <p id="consent-error" className="text-sm text-red-700" role="alert">
            {errors.consent}
          </p>
        )}
      </section>

      <SubmitButton pending="Saving…">Finish setup</SubmitButton>
    </form>
  );
}
