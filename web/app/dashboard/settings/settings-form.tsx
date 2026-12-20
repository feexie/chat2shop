"use client";

import { useActionState } from "react";
import { IndustryPicker } from "@/components/industry-picker";
import { FormMessage, SubmitButton, inputClass } from "@/components/form";
import { BUSINESS_NAME_MAX } from "@/lib/validation/onboarding";
import {
  DAYS,
  DAY_LABELS,
  DELIVERY_NOTE_MAX,
  type SettingsValues,
} from "@/lib/settings";
import { updateSettings, type SettingsState } from "./actions";

const MODES = [
  {
    value: "draft",
    label: "Draft (recommended)",
    hint: "Your assistant writes each reply and you approve it with one tap before it is sent.",
  },
  {
    value: "auto",
    label: "Auto",
    hint: "Replies are sent straight away. Payments are still confirmed only by your payment gateway.",
  },
] as const;

export function SettingsForm({ initial, hoursSet }: { initial: SettingsValues; hoursSet: boolean }) {
  // React 19 resets a form after its action runs. The action always returns
  // the values, and the form remounts with them (key = submission count, part
  // of the same state, so the remount and the new values arrive together):
  // radios, checkboxes and times all show what was typed or saved.
  const [state, action] = useActionState<SettingsState & { submission: number }, FormData>(
    async (prev, formData) => ({ ...(await updateSettings(prev, formData)), submission: prev.submission + 1 }),
    { submission: 0 },
  );
  const values = state.values ?? initial;
  const err = state.errors ?? {};
  const savedHours = hoursSet || Boolean(state.ok);

  return (
    <form key={state.submission} action={action} className="flex flex-col gap-5" noValidate>
      <div className="flex flex-col gap-1.5 rounded-2xl border border-line bg-white p-4">
        <label htmlFor="business_name" className="text-lg font-bold">
          Business name
        </label>
        <p id="business_name-hint" className="text-sm text-gray-600">
          Shown on your dashboard and used by your assistant when it talks to buyers.
        </p>
        <input
          id="business_name"
          name="business_name"
          required
          autoComplete="organization"
          maxLength={BUSINESS_NAME_MAX + 20}
          defaultValue={values.businessName}
          aria-invalid={err.businessName ? true : undefined}
          aria-describedby={err.businessName ? "business_name-error" : "business_name-hint"}
          className={inputClass}
        />
        {err.businessName && (
          <p id="business_name-error" role="alert" className="text-sm text-red-700">
            {err.businessName}
          </p>
        )}
      </div>

      <div className="rounded-2xl border border-line bg-white p-4">
        <IndustryPicker
          legend="What do you sell?"
          hint="Sets what new products start with. Products you already have do not change."
          value={values.industry}
          error={err.industry}
          large
        />
      </div>

      <fieldset className="flex flex-col gap-2 rounded-2xl border border-line bg-white p-4">
        <legend className="px-1 text-lg font-bold">Replies</legend>
        {MODES.map((mode) => (
          <label key={mode.value} className="flex cursor-pointer gap-3 rounded-xl border border-line p-3 has-checked:border-brand has-checked:bg-brand/5">
            <input
              type="radio"
              name="reply_mode"
              value={mode.value}
              defaultChecked={values.replyMode === mode.value}
              className="mt-1 size-4 accent-brand"
            />
            <span className="flex flex-col">
              <span className="font-semibold">{mode.label}</span>
              <span className="text-sm text-gray-600">{mode.hint}</span>
            </span>
          </label>
        ))}
        {err.replyMode && <p role="alert" className="text-sm text-red-700">{err.replyMode}</p>}
        <p className="text-xs text-gray-500">This takes effect once your assistant is connected to a channel.</p>
      </fieldset>

      <fieldset className="flex flex-col gap-1 rounded-2xl border border-line bg-white p-4">
        <legend className="px-1 text-lg font-bold">Business hours</legend>
        <p className="text-sm text-gray-600">
          Nigeria time. Outside these hours your assistant still answers questions and tells buyers you will
          process orders when you are back.
        </p>
        {!savedHours && (
          <p className="text-sm font-semibold text-amber-800">Suggested hours below. Not saved yet.</p>
        )}
        <ul className="mt-2 flex flex-col divide-y divide-line">
          {DAYS.map((day) => {
            const row = values.hours[day];
            const error = err[`hours_${day}`];
            return (
              <li key={day} className="flex flex-col gap-1 py-2">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <label className="flex min-h-11 w-32 items-center gap-2 font-semibold">
                    <input
                      type="checkbox"
                      name={`open_${day}`}
                      defaultChecked={row.open}
                      className="size-4 accent-brand"
                    />
                    {DAY_LABELS[day]}
                  </label>
                  <div className="flex items-center gap-2">
                    <label htmlFor={`from_${day}`} className="sr-only">
                      {DAY_LABELS[day]} opens
                    </label>
                    <input
                      id={`from_${day}`}
                      name={`from_${day}`}
                      type="time"
                      defaultValue={row.from}
                      aria-invalid={error ? true : undefined}
                      aria-describedby={error ? `hours_${day}-error` : undefined}
                      className={`${inputClass} w-32 py-2`}
                    />
                    <span aria-hidden className="text-gray-500">to</span>
                    <label htmlFor={`to_${day}`} className="sr-only">
                      {DAY_LABELS[day]} closes
                    </label>
                    <input
                      id={`to_${day}`}
                      name={`to_${day}`}
                      type="time"
                      defaultValue={row.to}
                      aria-invalid={error ? true : undefined}
                      aria-describedby={error ? `hours_${day}-error` : undefined}
                      className={`${inputClass} w-32 py-2`}
                    />
                  </div>
                </div>
                {error && (
                  <p id={`hours_${day}-error`} role="alert" className="text-sm text-red-700">
                    {error}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
        <p className="text-xs text-gray-500">Untick a day when you are closed. The times are then ignored.</p>
      </fieldset>

      <div className="flex flex-col gap-4 rounded-2xl border border-line bg-white p-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="delivery_note" className="text-lg font-bold">
            Delivery note
          </label>
          <p id="delivery_note-hint" className="text-sm text-gray-600">
            Describe how delivery works. Delivery fees will have their own field.
          </p>
          <textarea
            id="delivery_note"
            name="delivery_note"
            rows={4}
            maxLength={DELIVERY_NOTE_MAX + 100}
            defaultValue={values.deliveryNote}
            placeholder="e.g. Delivery within Abuja in 1 to 2 days. Other states 3 to 5 days by courier."
            aria-invalid={err.deliveryNote ? true : undefined}
            aria-describedby={err.deliveryNote ? "delivery_note-error" : "delivery_note-hint"}
            className={inputClass}
          />
          {err.deliveryNote && (
            <p id="delivery_note-error" role="alert" className="text-sm text-red-700">
              {err.deliveryNote}
            </p>
          )}
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="low_stock" className="text-lg font-bold">
            Low-stock alert
          </label>
          <p id="low_stock-hint" className="text-sm text-gray-600">
            Get an alert when a product has this many or fewer left. 0 means only when it sells out.
          </p>
          <input
            id="low_stock"
            name="low_stock"
            inputMode="numeric"
            defaultValue={values.lowStock}
            aria-invalid={err.lowStock ? true : undefined}
            aria-describedby={err.lowStock ? "low_stock-error" : "low_stock-hint"}
            className={`${inputClass} w-32`}
          />
          {err.lowStock && (
            <p id="low_stock-error" role="alert" className="text-sm text-red-700">
              {err.lowStock}
            </p>
          )}
        </div>
      </div>

      {state.ok && <FormMessage tone="info">Settings saved.</FormMessage>}
      {state.errors && <FormMessage tone="error">Some settings need fixing. See the messages above.</FormMessage>}
      {state.formError && <FormMessage tone="error">{state.formError}</FormMessage>}
      <SubmitButton pending="Saving…">Save settings</SubmitButton>
    </form>
  );
}
