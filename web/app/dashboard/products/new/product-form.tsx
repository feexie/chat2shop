"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { Field, FormMessage, SubmitButton, inputClass } from "@/components/form";
import { NAIRA_SIGN, formatNaira, parseNairaToKobo } from "@/lib/money";
import {
  PHOTO_BUCKET,
  PHOTO_INPUT_MAX_BYTES,
  PHOTO_MAX_PX,
  THUMB_MAX_PX,
  photoPaths,
} from "@/lib/photos";
import { resizeToJpeg } from "@/lib/image-resize";
import { createClient } from "@/lib/supabase/client";
import {
  PRODUCT_LIMITS,
  PRODUCT_STATUSES,
  STATUS_LABELS,
  formValues,
  readProductForm,
  validateProduct,
} from "@/lib/validation/product";
import { createProduct, type ProductFormState } from "./actions";

type Photo = { id: string; main: Blob; thumb: Blob; previewUrl: string };

const initialState: ProductFormState = { errors: {} };

function describedBy(id: string, error?: string, hint?: boolean) {
  if (error) return `${id}-error`;
  return hint ? `${id}-hint` : undefined;
}

export function ProductForm({
  vendorId,
  categories,
}: {
  vendorId: string;
  categories: { id: string; name: string }[];
}) {
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [photoError, setPhotoError] = useState<string>();
  const [preparing, setPreparing] = useState(false);
  const [pricePreview, setPricePreview] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);

  // Free the preview image when it is replaced or the form goes away.
  useEffect(() => () => {
    if (photo) URL.revokeObjectURL(photo.previewUrl);
  }, [photo]);

  async function choosePhoto(file: File | undefined) {
    setPhotoError(undefined);
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setPhotoError("That file is not a photo. Choose a JPG, PNG or WebP image.");
      return;
    }
    if (file.size > PHOTO_INPUT_MAX_BYTES) {
      setPhotoError("That photo is too large (over 25 MB). Choose a smaller one.");
      return;
    }
    setPreparing(true);
    try {
      const [main, thumb] = await Promise.all([
        resizeToJpeg(file, PHOTO_MAX_PX),
        resizeToJpeg(file, THUMB_MAX_PX),
      ]);
      setPhoto({ id: crypto.randomUUID(), main, thumb, previewUrl: URL.createObjectURL(main) });
    } catch {
      setPhotoError(
        "We could not read this photo. Try a JPG or PNG, or take the photo again.",
      );
    } finally {
      setPreparing(false);
    }
  }

  async function submitProduct(prev: ProductFormState, formData: FormData): Promise<ProductFormState> {
    const paths = photo ? photoPaths(vendorId, photo.id) : null;
    formData.set("photoPath", paths?.photo ?? "");
    const input = readProductForm(formData);
    const values = formValues(input);

    // Check the form first, so a bad form never uploads a photo.
    const check = validateProduct(input, vendorId);
    if (!check.ok || !photo || !paths) {
      return { errors: check.ok ? { photoPath: "Add a photo of the product." } : check.errors, values };
    }

    // Upload straight to Storage. Policies only allow this vendor's folder.
    // Docs: https://supabase.com/docs/reference/javascript/storage-from-upload
    const storage = createClient().storage.from(PHOTO_BUCKET);
    const options = { contentType: "image/jpeg", cacheControl: "31536000", upsert: false };
    const [mainUpload, thumbUpload] = await Promise.all([
      storage.upload(paths.photo, photo.main, options),
      storage.upload(paths.thumb, photo.thumb, options),
    ]);
    if (mainUpload.error || thumbUpload.error) {
      await storage.remove([paths.photo, paths.thumb]);
      return {
        errors: {},
        formError: "We could not upload the photo. Check your connection and try again.",
        values,
      };
    }

    // On success the server redirects; we only get here if saving failed.
    const result = await createProduct(prev, formData);
    await storage.remove([paths.photo, paths.thumb]);
    return result;
  }

  // React 19 resets a form after its action runs, and that reset puts each
  // <select> back to the option it was mounted with. The form remounts after
  // every submission (key = count, part of the same state, so the remount and
  // the returned values arrive together), so after an error the chosen
  // category and status stay.
  const [state, formAction] = useActionState<ProductFormState & { submission: number }, FormData>(
    async (prev, formData) => ({ ...(await submitProduct(prev, formData)), submission: prev.submission + 1 }),
    { ...initialState, submission: 0 },
  );

  const errors = state.errors;
  const values = state.values;
  const photoMessage = photoError ?? errors.photoPath;

  return (
    <form key={state.submission} action={formAction} className="flex flex-col gap-5" noValidate>
      {state.formError && <FormMessage tone="error">{state.formError}</FormMessage>}

      <div className="flex flex-col gap-2">
        <span className="text-sm font-semibold" id="photo-label">
          Photo
        </span>
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element -- local preview (blob: URL)
          <img
            src={photo.previewUrl}
            alt="Selected product photo"
            className="aspect-square w-full max-w-xs rounded-xl border border-line object-cover"
          />
        ) : (
          <div className="flex aspect-square w-full max-w-xs items-center justify-center rounded-xl border border-dashed border-line bg-cream text-sm text-gray-500">
            {preparing ? "Preparing photo…" : "No photo yet"}
          </div>
        )}
        <label className="inline-flex min-h-11 w-full max-w-xs cursor-pointer items-center justify-center rounded-xl border border-line bg-white px-4 text-sm font-semibold hover:bg-cream">
          {photo ? "Change photo" : "Take or choose a photo"}
          <input
            ref={fileInput}
            type="file"
            accept="image/*"
            className="sr-only"
            aria-labelledby="photo-label"
            aria-invalid={photoMessage ? true : undefined}
            aria-describedby={photoMessage ? "photo-error" : undefined}
            onChange={(event) => {
              void choosePhoto(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
        </label>
        {photoMessage && (
          <p id="photo-error" role="alert" className="text-sm text-red-700">
            {photoMessage}
          </p>
        )}
      </div>

      <Field id="name" label="Name" error={errors.name}>
        <input
          id="name"
          name="name"
          required
          maxLength={PRODUCT_LIMITS.nameMax}
          defaultValue={values?.name}
          placeholder="Navy Ankara Midi"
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

      <Field
        id="price"
        label="Price"
        hint={pricePreview || "In naira, for example 24000."}
        error={errors.price}
      >
        <div className="relative">
          <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-gray-500">
            {NAIRA_SIGN}
          </span>
          <input
            id="price"
            name="price"
            required
            inputMode="decimal"
            defaultValue={values?.price}
            placeholder="24,000"
            onChange={(event) => {
              const kobo = parseNairaToKobo(event.target.value);
              setPricePreview(kobo && kobo > 0 ? `Buyers see ${formatNaira(kobo)}` : "");
            }}
            aria-invalid={errors.price ? true : undefined}
            aria-describedby={describedBy("price", errors.price, true)}
            className={`${inputClass} pl-8`}
          />
        </div>
      </Field>

      <Field
        id="stock"
        label="How many in stock"
        error={errors.stock}
      >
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

      <Field id="sizes" label="Sizes (optional)" hint="Separate with commas, for example 10, 12, 14." error={errors.sizes}>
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

      <Field id="colours" label="Colours (optional)" hint="Separate with commas, for example navy, red." error={errors.colours}>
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

      <Field id="description" label="Description (optional)" hint="Fabric, fit, what makes it special. Your assistant uses this to answer buyers." error={errors.description}>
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

      <SubmitButton pending="Saving product…">Save product</SubmitButton>
    </form>
  );
}
