import type { PhotoZip } from "@/lib/import/photo-zip";
import { photoKey } from "@/lib/import/photo-zip";
import type { PreparedPhoto } from "@/lib/import/save-import";
import { PHOTO_BUCKET, thumbPathFor } from "@/lib/photos";
import { createClient } from "@/lib/supabase/client";
import { preparePhoto } from "../photo-picker";

/**
 * Unpack one photo from the ZIP and shrink it with the product form's own
 * rules and naming (preparePhoto). `send` puts the photo and its thumbnail in
 * Storage with the same options as the form; policies only allow this
 * vendor's folder.
 */
export async function photoFromZip(zip: PhotoZip, name: string, vendorId: string): Promise<PreparedPhoto | string> {
  const entry = zip.get(photoKey(name));
  if (!entry || entry.problem) return entry?.problem ?? `${name} not found in the ZIP`;
  const photo = await preparePhoto(await entry.open(), vendorId);
  if (typeof photo === "string") return photo;
  URL.revokeObjectURL(photo.src); // no picture is shown here
  const { path, files } = photo;

  // Docs: https://supabase.com/docs/reference/javascript/storage-from-upload
  const upload = async (to: string, file: Blob) => {
    const { error } = await createClient()
      .storage.from(PHOTO_BUCKET)
      .upload(to, file, { contentType: "image/jpeg", cacheControl: "31536000", upsert: false });
    // 409: it arrived before, but the answer got lost. Names are random, so it is this file.
    return !error || (error as { statusCode?: string }).statusCode === "409";
  };
  return {
    path,
    send: async () =>
      files !== undefined &&
      (await Promise.all([upload(path, files.main), upload(thumbPathFor(path), files.thumb)])).every(Boolean),
  };
}
