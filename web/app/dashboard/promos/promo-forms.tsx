"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { Field, FormMessage, SubmitButton, inputClass } from "@/components/form";
import { MAX_DISCOUNT_PCT } from "@/lib/money";
import { createPromo, stopPromo, type PromoFormState, type StopPromoState } from "./actions";

const smallButton =
  "min-h-11 rounded-xl border border-line bg-white px-3.5 text-sm font-semibold hover:bg-cream";

export type PromoView = {
  id: string;
  categoryId: string;
  categoryName: string;
  discountPct: number;
  state: "active" | "scheduled";
  startsLabel: string;
  endsLabel: string;
  /** Fixed-price products in the category: the ones the promo lowers. */
  productCount: number;
};

export function NewPromoForm({
  categories,
  defaultStart,
}: {
  categories: { id: string; name: string }[];
  /** Now, as a datetime-local value in Nigeria time. */
  defaultStart: string;
}) {
  // A new key after each save resets the form to empty. The count is part of
  // the action state, so the remount and the new state arrive together.
  const [state, action] = useActionState<PromoFormState & { saves: number }, FormData>(
    async (prev, formData) => {
      const result = await createPromo(prev, formData);
      return { ...result, saves: prev.saves + (result.ok ? 1 : 0) };
    },
    { saves: 0 },
  );
  const values = state.values;
  const err = state.errors ?? {};
  const describedBy = (id: string, hint: boolean) =>
    err[id as keyof typeof err] ? `${id}-error` : hint ? `${id}-hint` : undefined;

  return (
    <form key={state.saves} action={action} className="flex flex-col gap-4" noValidate>
      <h2 className="text-lg font-bold">New promo</h2>
      <p className="text-sm text-gray-600">
        A promo lowers fixed prices only. Prices per night, month or year, and prices on request, stay the same.
      </p>
      {state.ok && <FormMessage tone="info">Promo saved.</FormMessage>}
      <Field id="categoryId" label="Category" error={err.categoryId}>
        {/* React 19 resets a form after its action runs, and that reset puts a
            <select> back to the option it was mounted with, not to a changed
            defaultValue. So the select remounts for each category sent back:
            after any error (overlap included) the chosen category stays. */}
        <select
          key={values?.categoryId ?? ""}
          id="categoryId"
          name="categoryId"
          defaultValue={values?.categoryId ?? ""}
          aria-invalid={err.categoryId ? true : undefined}
          aria-describedby={describedBy("categoryId", false)}
          className={inputClass}
        >
          <option value="" disabled>
            Choose a category
          </option>
          {categories.map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
            </option>
          ))}
        </select>
      </Field>
      <Field id="discount" label="Discount (%)" hint={`A whole number from 1 to ${MAX_DISCOUNT_PCT}.`} error={err.discount}>
        <input
          id="discount"
          name="discount"
          inputMode="numeric"
          placeholder="15"
          defaultValue={values?.discount ?? ""}
          aria-invalid={err.discount ? true : undefined}
          aria-describedby={describedBy("discount", true)}
          className={`${inputClass} sm:w-32`}
        />
      </Field>
      <div className="flex flex-col gap-4 sm:flex-row">
        <div className="sm:flex-1">
          <Field id="startsAt" label="Starts" hint="Nigeria time. A time already past starts the promo now." error={err.startsAt}>
            <input
              id="startsAt"
              name="startsAt"
              type="datetime-local"
              defaultValue={values?.startsAt ?? defaultStart}
              aria-invalid={err.startsAt ? true : undefined}
              aria-describedby={describedBy("startsAt", true)}
              className={inputClass}
            />
          </Field>
        </div>
        <div className="sm:flex-1">
          <Field id="endsAt" label="Ends" hint="Nigeria time." error={err.endsAt}>
            <input
              id="endsAt"
              name="endsAt"
              type="datetime-local"
              defaultValue={values?.endsAt ?? ""}
              aria-invalid={err.endsAt ? true : undefined}
              aria-describedby={describedBy("endsAt", true)}
              className={inputClass}
            />
          </Field>
        </div>
      </div>
      {state.formError && <FormMessage tone="error">{state.formError}</FormMessage>}
      <SubmitButton pending="Saving…">Save promo</SubmitButton>
    </form>
  );
}

export function PromoList({ title, promos, empty }: { title: string; promos: PromoView[]; empty: string }) {
  return (
    <section className="flex flex-col gap-2" aria-label={title}>
      <h2 className="text-lg font-bold">{title}</h2>
      {promos.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line bg-white px-4 py-5 text-sm text-gray-600">{empty}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-line rounded-2xl border border-line bg-white">
          {promos.map((promo) => (
            <PromoItem key={promo.id} promo={promo} />
          ))}
        </ul>
      )}
    </section>
  );
}

function PromoItem({ promo }: { promo: PromoView }) {
  const [confirming, setConfirming] = useState(false);
  const [state, action] = useActionState<StopPromoState, FormData>(stopPromo, {});
  const verb = promo.state === "active" ? "End now" : "Cancel";
  return (
    <li className="flex flex-col gap-2 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <p className="font-semibold">
            {promo.categoryName}{" "}
            <span className="ml-1 rounded-full bg-brand px-2 py-0.5 text-xs font-bold text-white">
              −{promo.discountPct}%
            </span>
          </p>
          <p className="text-sm text-gray-600">
            {promo.state === "active" ? `Ends ${promo.endsLabel}` : `${promo.startsLabel} to ${promo.endsLabel}`}
          </p>
          <Link
            href={`/dashboard/products?category=${promo.categoryId}`}
            className="text-sm font-semibold text-brand hover:text-brand-dark"
          >
            {promo.productCount === 0
              ? "No fixed-price products in this category yet"
              : `${promo.productCount === 1 ? "1 product" : `${promo.productCount} products`}: see deal prices`}
          </Link>
        </div>
        {!confirming && (
          <button type="button" className={smallButton} onClick={() => setConfirming(true)}>
            {verb}
          </button>
        )}
      </div>
      {confirming && (
        <form action={action} className="flex flex-col gap-2 rounded-xl bg-cream p-3 sm:flex-row sm:items-center">
          <input type="hidden" name="id" value={promo.id} />
          <p className="text-sm sm:flex-1">
            {promo.state === "active"
              ? "End this promo now? Buyers go back to the normal price straight away."
              : "Cancel this scheduled promo?"}
          </p>
          <div className="flex gap-2">
            <div className="flex-1 sm:w-32">
              <SubmitButton pending="Working…">{verb}</SubmitButton>
            </div>
            <button type="button" className={smallButton} onClick={() => setConfirming(false)}>
              Keep it
            </button>
          </div>
        </form>
      )}
      {state.error && <FormMessage tone="error">{state.error}</FormMessage>}
    </li>
  );
}
