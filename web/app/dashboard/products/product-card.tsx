"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { FormMessage, SubmitButton, inputClass } from "@/components/form";
import type { CatalogueProduct } from "@/lib/catalogue";
import { NAIRA_SIGN, koboToNairaInput, parseNairaToKobo } from "@/lib/money";
import { publicPhotoUrl, thumbPathFor } from "@/lib/photos";
import { priceLabel } from "@/lib/price";
import { updatePriceAndStock, type QuickEditState } from "./actions";

const smallButton =
  "min-h-11 rounded-xl border border-line bg-white px-3 text-sm font-semibold hover:bg-cream";

export function ProductCard({ product, supabaseUrl }: { product: CatalogueProduct; supabaseUrl: string }) {
  const [editing, setEditing] = useState(false);
  const [state, action] = useActionState<QuickEditState, FormData>(async (prev, formData) => {
    const result = await updatePriceAndStock(prev, formData);
    if (result.ok) setEditing(false);
    return result;
  }, {});
  const [pricePreview, setPricePreview] = useState("");

  const dimmed = product.shown !== "active";
  const hasPrice = product.priceKobo !== null;
  const priceId = `price-${product.id}`;
  const stockId = `stock-${product.id}`;

  return (
    <li className="flex flex-col overflow-hidden rounded-2xl border border-line bg-white">
      <div className="relative aspect-square bg-cream">
        {product.photoPath ? (
          // eslint-disable-next-line @next/next/no-img-element -- 400 px thumbnail from public Storage; next/image would only add Vercel quota
          <img
            src={publicPhotoUrl(supabaseUrl, thumbPathFor(product.photoPath))}
            alt=""
            width={400}
            height={400}
            loading="lazy"
            decoding="async"
            className={`size-full object-cover ${dimmed ? "opacity-60" : ""}`}
          />
        ) : (
          <div className="flex size-full items-center justify-center text-xs text-gray-400">No photo</div>
        )}
        {product.shown === "sold_out" && (
          <span className="absolute left-2 top-2 rounded-full bg-ink px-2.5 py-1 text-xs font-bold text-white">
            Sold out
          </span>
        )}
        {product.shown === "hidden" && (
          <span className="absolute left-2 top-2 rounded-full bg-gray-200 px-2.5 py-1 text-xs font-bold text-gray-700">
            Hidden
          </span>
        )}
        {product.deal && product.shown !== "hidden" && (
          <span className="absolute right-2 top-2 rounded-full bg-brand px-2.5 py-1 text-xs font-bold text-white">
            −{product.deal.pct}%
          </span>
        )}
        {product.photoCount > 1 && (
          <span className="absolute bottom-2 right-2 rounded-full bg-ink/80 px-2.5 py-1 text-xs font-bold text-white">
            {`+${product.photoCount - 1} ${product.photoCount === 2 ? "photo" : "photos"}`}
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-1 p-3">
        <Link
          href={`/dashboard/products/${product.id}`}
          className="line-clamp-2 font-semibold leading-snug hover:text-brand"
        >
          {product.name}
        </Link>
        <p className="text-xs text-gray-500">{product.categoryName}</p>

        {editing ? (
          <form action={action} className="mt-2 flex flex-col gap-2" noValidate>
            <input type="hidden" name="id" value={product.id} />
            {/* Price on request: no price field, so only the stock is saved. */}
            {product.priceKobo !== null && (
              <>
                <label htmlFor={priceId} className="text-xs font-semibold">
                  Price
                </label>
                <div className="relative">
                  <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-gray-500">
                    {NAIRA_SIGN}
                  </span>
                  <input
                    id={priceId}
                    name="price"
                    inputMode="decimal"
                    defaultValue={state.values?.price ?? koboToNairaInput(product.priceKobo)}
                    onChange={(event) => {
                      const kobo = parseNairaToKobo(event.target.value);
                      setPricePreview(kobo && kobo > 0 ? priceLabel(kobo, product.pricePeriod) : "");
                    }}
                    aria-invalid={state.errors?.price ? true : undefined}
                    aria-describedby={state.errors?.price ? `${priceId}-error` : undefined}
                    className={`${inputClass} py-2 pl-7`}
                  />
                </div>
                {state.errors?.price ? (
                  <p id={`${priceId}-error`} role="alert" className="text-xs text-red-700">
                    {state.errors.price}
                  </p>
                ) : (
                  pricePreview && <p className="text-xs text-gray-500">{product.pricePeriod ? "Shown as" : "Buyers see"} {pricePreview}</p>
                )}
              </>
            )}
            <label htmlFor={stockId} className="text-xs font-semibold">
              Stock
            </label>
            <input
              id={stockId}
              name="stock"
              inputMode="numeric"
              defaultValue={state.values?.stock ?? String(product.stock)}
              aria-invalid={state.errors?.stock ? true : undefined}
              aria-describedby={state.errors?.stock ? `${stockId}-error` : undefined}
              className={`${inputClass} py-2`}
            />
            {state.errors?.stock && (
              <p id={`${stockId}-error`} role="alert" className="text-xs text-red-700">
                {state.errors.stock}
              </p>
            )}
            {state.formError && <FormMessage tone="error">{state.formError}</FormMessage>}
            <div className="flex gap-2">
              <div className="flex-1">
                <SubmitButton pending="Saving…">Save</SubmitButton>
              </div>
              <button
                type="button"
                className={smallButton}
                onClick={() => {
                  setEditing(false);
                  setPricePreview("");
                }}
              >
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <>
            <div className="mt-1 flex flex-wrap items-baseline gap-x-2">
              {product.deal ? (
                <>
                  <span className="font-bold text-brand">{priceLabel(product.deal.priceKobo, product.pricePeriod)}</span>
                  <span className="text-sm text-gray-500 line-through">
                    {priceLabel(product.priceKobo, product.pricePeriod)}
                  </span>
                </>
              ) : (
                <span className="font-bold">{priceLabel(product.priceKobo, product.pricePeriod)}</span>
              )}
              {product.negotiable && <span className="text-xs text-gray-600">Negotiable</span>}
            </div>
            <p className={`text-sm ${product.stock === 0 ? "font-semibold text-red-700" : "text-gray-600"}`}>
              {product.stock === 0 ? "0 in stock" : `${product.stock} in stock`}
            </p>
            <button
              type="button"
              className={`${smallButton} mt-auto w-full`}
              onClick={() => setEditing(true)}
              aria-label={`${hasPrice ? "Edit price and stock" : "Edit stock"} of ${product.name}`}
            >
              {hasPrice ? "Edit price & stock" : "Edit stock"}
            </button>
            <Link
              href={`/dashboard/products/${product.id}/edit`}
              aria-label={`Edit everything about ${product.name}`}
              className="flex min-h-11 items-center justify-center text-sm font-semibold text-brand hover:text-brand-dark"
            >
              Edit everything
            </Link>
          </>
        )}
      </div>
    </li>
  );
}

export function CatalogueGrid({
  products,
  supabaseUrl,
}: {
  products: CatalogueProduct[];
  supabaseUrl: string;
}) {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {products.map((product) => (
        <ProductCard key={product.id} product={product} supabaseUrl={supabaseUrl} />
      ))}
    </ul>
  );
}
