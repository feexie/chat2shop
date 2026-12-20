"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { unstable_rethrow } from "next/navigation";
import { Field, FormMessage, SubmitButton, inputClass } from "@/components/form";
import {
  PRICE_MODES,
  PRICE_PERIODS,
  templateFor,
  type Industry,
  type ListingType,
  type PriceMode,
} from "@/lib/industry-templates";
import { NAIRA_SIGN, koboToNairaInput, parseNairaToKobo } from "@/lib/money";
import { PHOTO_BUCKET, publicPhotoUrl, thumbPathFor } from "@/lib/photos";
import { PRICE_MODE_LABELS, priceLabel } from "@/lib/price";
import type { ProductDetails } from "@/lib/products";
import { createClient } from "@/lib/supabase/client";
import {
  PRODUCT_LIMITS,
  PRODUCT_STATUSES,
  STATUS_LABELS,
  formValues,
  readProductForm,
  validateProduct,
  type ProductFormValues,
} from "@/lib/validation/product";
import { DetailFields, detailRows, filledRows } from "./detail-fields";
import { PhotoPicker, type FormPhoto } from "./photo-picker";
import { saveProduct, type ProductFormState } from "./save-product";

function describedBy(id: string, error?: string, hint?: boolean) {
  if (error) return `${id}-error`;
  return hint ? `${id}-hint` : undefined;
}

function startValues(product?: ProductDetails): ProductFormValues | undefined {
  return (
    product && {
      name: product.name,
      categoryId: product.categoryId,
      description: product.description,
      sizes: product.sizes.join(", "),
      colours: product.colours.join(", "),
      stock: String(product.stock),
      status: product.status,
    }
  );
}

/** New product, or edit when `product` is given. The industry template sets what a new one starts with. */
export function ProductForm({
  vendorId,
  industry,
  categories,
  supabaseUrl,
  product,
}: {
  vendorId: string;
  industry: Industry;
  categories: { id: string; name: string }[];
  supabaseUrl: string;
  product?: ProductDetails;
}) {
  const template = templateFor(industry);
  const [photos, setPhotos] = useState<FormPhoto[]>(() =>
    (product?.photos ?? []).map((path) => ({ path, src: publicPhotoUrl(supabaseUrl, thumbPathFor(path)) })),
  );
  const [preparing, setPreparing] = useState(false);
  const [progress, setProgress] = useState("");
  const [details, setDetails] = useState(() => detailRows(template, product?.details ?? []));
  const [priceMode, setPriceMode] = useState<PriceMode>(product?.priceMode ?? template.default_price_mode);
  const [price, setPrice] = useState(() =>
    product && product.priceKobo !== null ? koboToNairaInput(product.priceKobo) : "",
  );
  // The usual period for this industry (a year for property), ready if the vendor picks per period.
  const [pricePeriod, setPricePeriod] = useState<string>(
    product?.pricePeriod ??
      template.default_price_period ??
      template.listing_types?.find((type) => type.default_price_period)?.default_price_period ??
      "",
  );
  const [negotiable, setNegotiable] = useState(product?.negotiable ?? template.default_negotiable);

  // Preview images to free when the form goes away.
  const previews = useRef(new Set<string>());
  useEffect(() => {
    const urls = previews.current;
    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, []);
  // Files already in Storage from a save that failed later, so a retry does not send them again.
  const uploaded = useRef(new Set<string>());

  function addPhoto(photo: FormPhoto) {
    previews.current.add(photo.src);
    setPhotos((current) => [...current, photo]);
  }

  function chooseListingType(type: ListingType) {
    setPriceMode(type.default_price_mode);
    if (type.default_price_period) setPricePeriod(type.default_price_period);
    setNegotiable(type.default_negotiable);
  }

  /** Upload straight to Storage. Policies only allow this vendor's folder. False if one failed. */
  async function uploadPhotos(): Promise<boolean> {
    // Docs: https://supabase.com/docs/reference/javascript/storage-from-upload
    const storage = createClient().storage.from(PHOTO_BUCKET);
    const send = async (path: string, file: Blob) => {
      if (uploaded.current.has(path)) return true;
      const { error } = await storage.upload(path, file, {
        contentType: "image/jpeg",
        cacheControl: "31536000",
        upsert: false,
      });
      // 409: it arrived before, but the answer got lost. Names are random, so it is this file.
      const ok = !error || (error as { statusCode?: string }).statusCode === "409";
      if (ok) uploaded.current.add(path);
      return ok;
    };
    const waiting = photos.filter((photo) => photo.files);
    for (const [i, { path, files }] of waiting.entries()) {
      if (!files) continue;
      setProgress(`Sending photo ${i + 1} of ${waiting.length}…`);
      const sent = await Promise.all([send(path, files.main), send(thumbPathFor(path), files.thumb)]);
      if (sent.includes(false)) return false;
    }
    return true;
  }

  async function submitProduct(prev: ProductFormState, formData: FormData): Promise<ProductFormState> {
    const input = readProductForm(formData);
    const values = formValues(input);
    const fail = (formError: string): ProductFormState => ({ errors: {}, formError, values });
    if (preparing) return fail("Your photos are still being prepared. Wait a moment, then save.");

    // Check the form first, so a bad form never uploads a photo.
    const check = validateProduct(input, {
      vendorId,
      industry,
      photoRequired: !product || product.photos.length > 0,
    });
    if (!check.ok) return { errors: check.errors, values };

    const sent = await uploadPhotos().catch(() => false);
    setProgress("");
    if (!sent) return fail("We could not send your photos. Check your connection and save again.");

    try {
      // On success the server redirects; we only get an answer if saving failed.
      return await saveProduct(prev, formData);
    } catch (error) {
      unstable_rethrow(error); // the redirect
      return fail("The connection dropped while saving. Check your products first: it may be saved already.");
    }
  }

  // React 19 resets a form after its action runs, and that reset puts each
  // <select> back to the option it was mounted with. The form remounts after
  // every submission (key = count, part of the same state, so the remount and
  // the returned values arrive together), so after an error the chosen
  // category and status stay. Photos, price and details live in the state
  // above, outside the form, so they stay too.
  const [state, formAction] = useActionState<ProductFormState & { submission: number }, FormData>(
    async (prev, formData) => ({ ...(await submitProduct(prev, formData)), submission: prev.submission + 1 }),
    { errors: {}, submission: 0 },
  );

  const errors = state.errors;
  const values = state.values ?? startValues(product);
  const kobo = parseNairaToKobo(price);
  const period = priceMode === "per_period" ? (PRICE_PERIODS.find((p) => p === pricePeriod) ?? null) : null;
  const preview =
    kobo && kobo > 0 && (priceMode === "fixed" || period)
      ? `${period ? "Shown as" : "Buyers see"} ${priceLabel(kobo, period)}`
      : "";
  // Sizes and colours only where the industry uses them, or the product already has some.
  const showSizes = template.excel_columns.includes("sizes") || Boolean(product?.sizes.length);
  const showColours = template.excel_columns.includes("colours") || Boolean(product?.colours.length);

  return (
    <form key={state.submission} action={formAction} className="flex flex-col gap-5" noValidate>
      {product && <input type="hidden" name="productId" value={product.id} />}
      {photos.map((photo) => (
        <input key={photo.path} type="hidden" name="photo" value={photo.path} />
      ))}
      {photos
        .filter((photo) => photo.files)
        .map((photo) => (
          <input key={photo.path} type="hidden" name="newPhoto" value={photo.path} />
        ))}
      {filledRows(details).map((row) => (
        <span key={row.key} hidden>
          <input type="hidden" name="detailLabel" value={row.label} />
          <input type="hidden" name="detailValue" value={row.value} />
        </span>
      ))}

      <PhotoPicker
        vendorId={vendorId}
        photos={photos}
        guidance={template.photo_guidance}
        error={errors.photos}
        preparing={preparing}
        onPreparing={setPreparing}
        onAdd={addPhoto}
        onChange={setPhotos}
      />

      <Field id="name" label="Name" error={errors.name}>
        <input
          id="name"
          name="name"
          required
          maxLength={PRODUCT_LIMITS.nameMax}
          defaultValue={values?.name}
          aria-invalid={errors.name ? true : undefined}
          aria-describedby={describedBy("name", errors.name)}
          className={inputClass}
        />
      </Field>

      <Field id="categoryId" label="Category" error={errors.categoryId}>
        <select
          id="categoryId"
          name="categoryId"
          required
          defaultValue={values?.categoryId ?? (categories.length === 1 ? categories[0].id : "")}
          aria-invalid={errors.categoryId ? true : undefined}
          aria-describedby={describedBy("categoryId", errors.categoryId)}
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

      <Field id="priceMode" label="How is it priced?" error={errors.priceMode}>
        <select
          id="priceMode"
          name="priceMode"
          value={priceMode}
          onChange={(event) => setPriceMode(event.target.value as PriceMode)}
          aria-invalid={errors.priceMode ? true : undefined}
          aria-describedby={describedBy("priceMode", errors.priceMode)}
          className={inputClass}
        >
          {PRICE_MODES.map((mode) => (
            <option key={mode} value={mode}>
              {PRICE_MODE_LABELS[mode]}
            </option>
          ))}
        </select>
      </Field>

      {priceMode === "on_request" ? (
        <p className="text-sm text-gray-600">
          No price is stored or shown. When a buyer asks, your assistant says you will confirm it.
        </p>
      ) : (
        <>
          <Field id="price" label="Price" hint={preview || "In naira, for example 24000."} error={errors.price}>
            <div className="relative">
              <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-gray-500">
                {NAIRA_SIGN}
              </span>
              <input
                id="price"
                name="price"
                required
                inputMode="decimal"
                value={price}
                placeholder="24,000"
                onChange={(event) => setPrice(event.target.value)}
                aria-invalid={errors.price ? true : undefined}
                aria-describedby={describedBy("price", errors.price, true)}
                className={`${inputClass} pl-8`}
              />
            </div>
          </Field>
          {priceMode === "per_period" && (
            <Field id="pricePeriod" label="For each" error={errors.pricePeriod}>
              <select
                id="pricePeriod"
                name="pricePeriod"
                value={pricePeriod}
                onChange={(event) => setPricePeriod(event.target.value)}
                aria-invalid={errors.pricePeriod ? true : undefined}
                aria-describedby={describedBy("pricePeriod", errors.pricePeriod)}
                className={inputClass}
              >
                <option value="" disabled>
                  Choose
                </option>
                <option value="night">Night</option>
                <option value="month">Month</option>
                <option value="year">Year</option>
              </select>
            </Field>
          )}
          <label className="flex min-h-11 items-center gap-3 text-sm font-semibold">
            <input
              type="checkbox"
              name="negotiable"
              checked={negotiable}
              onChange={(event) => setNegotiable(event.target.checked)}
              className="size-5 shrink-0 accent-brand"
            />
            Negotiable (you are open to offers)
          </label>
        </>
      )}

      <Field id="stock" label="How many in stock" error={errors.stock}>
        <input
          id="stock"
          name="stock"
          required
          inputMode="numeric"
          defaultValue={values?.stock ?? "1"}
          aria-invalid={errors.stock ? true : undefined}
          aria-describedby={describedBy("stock", errors.stock)}
          className={inputClass}
        />
      </Field>

      {showSizes && (
        <Field
          id="sizes"
          label="Sizes (optional)"
          hint="Separate with commas, for example 10, 12, 14."
          error={errors.sizes}
        >
          <input
            id="sizes"
            name="sizes"
            defaultValue={values?.sizes}
            placeholder="10, 12, 14"
            aria-invalid={errors.sizes ? true : undefined}
            aria-describedby={describedBy("sizes", errors.sizes, true)}
            className={inputClass}
          />
        </Field>
      )}

      {showColours && (
        <Field
          id="colours"
          label="Colours (optional)"
          hint="Separate with commas, for example navy, red."
          error={errors.colours}
        >
          <input
            id="colours"
            name="colours"
            defaultValue={values?.colours}
            placeholder="navy, red"
            aria-invalid={errors.colours ? true : undefined}
            aria-describedby={describedBy("colours", errors.colours, true)}
            className={inputClass}
          />
        </Field>
      )}

      <DetailFields
        rows={details}
        listingTypes={template.listing_types}
        error={errors.details}
        onChange={setDetails}
        onListingType={chooseListingType}
      />

      <Field
        id="description"
        label="Description (optional)"
        hint="What makes it special. Your assistant uses this to answer buyers."
        error={errors.description}
      >
        <textarea
          id="description"
          name="description"
          rows={4}
          maxLength={PRODUCT_LIMITS.descriptionMax}
          defaultValue={values?.description}
          aria-invalid={errors.description ? true : undefined}
          aria-describedby={describedBy("description", errors.description, true)}
          className={inputClass}
        />
      </Field>

      <Field id="status" label="Status" error={errors.status}>
        <select
          id="status"
          name="status"
          defaultValue={values?.status ?? "active"}
          aria-invalid={errors.status ? true : undefined}
          aria-describedby={describedBy("status", errors.status)}
          className={inputClass}
        >
          {PRODUCT_STATUSES.map((status) => (
            <option key={status} value={status}>
              {STATUS_LABELS[status]}
            </option>
          ))}
        </select>
      </Field>

      {Object.keys(errors).length > 0 && (
        <FormMessage tone="error">Some parts need fixing. See the messages above.</FormMessage>
      )}
      {state.formError && <FormMessage tone="error">{state.formError}</FormMessage>}
      <SubmitButton pending={progress || "Saving product…"}>
        {product ? "Save changes" : "Save product"}
      </SubmitButton>
    </form>
  );
}
