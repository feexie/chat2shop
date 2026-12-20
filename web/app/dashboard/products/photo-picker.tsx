"use client";

import { useState } from "react";
import { resizeToJpeg } from "@/lib/image-resize";
import { MAX_PRODUCT_PHOTOS, type IndustryTemplate } from "@/lib/industry-templates";
import {
  PHOTO_INPUT_MAX_BYTES,
  PHOTO_MAX_PX,
  PHOTO_STORED_MAX_BYTES,
  PHOTO_TYPES,
  THUMB_MAX_PX,
  moveItem,
  photoPaths,
} from "@/lib/photos";

/** One photo in the form. `files` is set only for a photo chosen now, not yet saved. */
export type FormPhoto = { path: string; src: string; files?: { main: Blob; thumb: Blob } };

const button =
  "inline-flex min-h-11 items-center justify-center rounded-xl border border-line bg-white px-3 text-sm font-semibold hover:bg-cream disabled:opacity-40";
const pickButton = `${button} flex-1 cursor-pointer has-disabled:cursor-default has-disabled:opacity-40`;

/** Check and shrink one file. Returns the photo, or a message to show. */
export async function preparePhoto(file: File, vendorId: string): Promise<FormPhoto | string> {
  if (!PHOTO_TYPES.includes(file.type)) return `${file.name} is not a JPG, PNG or WebP photo.`;
  if (file.size > PHOTO_INPUT_MAX_BYTES) return `${file.name} is too large (over 25 MB).`;
  try {
    const main = await resizeToJpeg(file, PHOTO_MAX_PX);
    if (main.size > PHOTO_STORED_MAX_BYTES) return `${file.name} is too large (over 5 MB after shrinking).`;
    const thumb = await resizeToJpeg(main, THUMB_MAX_PX); // from the small copy: less memory on phones
    return {
      path: photoPaths(vendorId, crypto.randomUUID()).photo,
      src: URL.createObjectURL(thumb),
      files: { main, thumb },
    };
  } catch {
    return `We could not read ${file.name}. Try a JPG or PNG, or take the photo again.`;
  }
}

export function PhotoPicker({
  vendorId,
  photos,
  guidance,
  error,
  preparing,
  onPreparing,
  onAdd,
  onChange,
}: {
  vendorId: string;
  photos: FormPhoto[];
  guidance: IndustryTemplate["photo_guidance"];
  error?: string;
  preparing: boolean;
  onPreparing: (busy: boolean) => void;
  onAdd: (photo: FormPhoto) => void;
  onChange: (photos: FormPhoto[]) => void;
}) {
  const [problems, setProblems] = useState<string[]>([]);
  const room = MAX_PRODUCT_PHOTOS - photos.length;
  const full = room <= 0;

  async function choose(list: FileList | null) {
    const files = [...(list ?? [])];
    if (files.length === 0) return;
    const found: string[] = [];
    const extra = files.length - room;
    if (extra > 0) {
      found.push(
        `A product can have at most ${MAX_PRODUCT_PHOTOS} photos, so ${extra} of these ${files.length} ${extra === 1 ? "was" : "were"} not added.`,
      );
    }
    setProblems([]);
    onPreparing(true);
    try {
      // One at a time: ten full-size photos at once can crash a phone browser.
      for (const file of files.slice(0, room)) {
        const result = await preparePhoto(file, vendorId);
        if (typeof result === "string") found.push(result);
        else onAdd(result);
      }
    } finally {
      setProblems(found);
      onPreparing(false);
    }
  }

  const messages = error ? [error, ...problems] : problems;
  const input = (props: { multiple?: boolean; capture?: "environment" }) => (
    <input
      type="file"
      accept={PHOTO_TYPES.join(",")}
      className="sr-only"
      disabled={full || preparing}
      aria-invalid={messages.length > 0 ? true : undefined}
      aria-describedby={messages.length > 0 ? "photo-error" : "photo-hint"}
      onChange={(event) => {
        void choose(event.target.files);
        event.target.value = "";
      }}
      {...props}
    />
  );

  return (
    <div role="group" aria-labelledby="photo-label" className="flex flex-col gap-2">
      <span className="text-sm font-semibold" id="photo-label">
        Photos ({photos.length} of {MAX_PRODUCT_PHOTOS})
      </span>
      <p id="photo-hint" className="text-sm text-gray-500">
        {guidance.recommended_count === 1
          ? `One clear photo is enough. ${guidance.shots[0]}.`
          : `We suggest ${guidance.recommended_count}: ${guidance.shots.join("; ")}.`}
      </p>

      {photos.length > 0 && (
        <ol className="flex flex-col divide-y divide-line rounded-xl border border-line bg-white">
          {photos.map((photo, i) => (
            <li key={photo.path} className="flex gap-3 p-3">
              {/* eslint-disable-next-line @next/next/no-img-element -- small local preview or ready thumbnail */}
              <img
                src={photo.src}
                alt={`Photo ${i + 1}`}
                width={80}
                height={80}
                className="size-20 shrink-0 rounded-xl border border-line object-cover"
              />
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                {i === 0 ? (
                  <p className="flex min-h-11 items-center text-sm font-bold text-accent">Main photo</p>
                ) : (
                  <button
                    type="button"
                    className={button}
                    onClick={() => onChange(moveItem(photos, i, 0))}
                    aria-label={`Make photo ${i + 1} the main photo`}
                  >
                    Make main
                  </button>
                )}
                <div className="flex gap-2">
                  <button
                    type="button"
                    className={`${button} w-11`}
                    disabled={i === 0}
                    onClick={() => onChange(moveItem(photos, i, i - 1))}
                    aria-label={`Move photo ${i + 1} up`}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className={`${button} w-11`}
                    disabled={i === photos.length - 1}
                    onClick={() => onChange(moveItem(photos, i, i + 1))}
                    aria-label={`Move photo ${i + 1} down`}
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    className={`${button} flex-1`}
                    onClick={() => onChange(photos.filter((p) => p.path !== photo.path))}
                    aria-label={`Remove photo ${i + 1}`}
                  >
                    Remove
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}

      {/* Two buttons, because some Android versions leave the camera out when several photos can be chosen. */}
      <div className="flex gap-2">
        <label className={pickButton}>
          Take a photo
          {input({ capture: "environment" })}
        </label>
        <label className={pickButton}>
          Choose photos
          {input({ multiple: true })}
        </label>
      </div>
      <p role="status" className="text-sm text-gray-500">
        {preparing
          ? "Preparing photos…"
          : full
            ? `That is the most a product can have: ${MAX_PRODUCT_PHOTOS} photos.`
            : ""}
      </p>
      {messages.length > 0 && (
        <div id="photo-error" role="alert" className="flex flex-col gap-1 text-sm text-red-700">
          {messages.map((message, i) => (
            <p key={i}>{message}</p>
          ))}
        </div>
      )}
    </div>
  );
}
