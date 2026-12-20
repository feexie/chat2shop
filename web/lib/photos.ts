// Product photo paths and sizes. Safe in the browser and on the server.
// Bucket and policies: supabase/migrations/003_product_photos.sql.

export const PHOTO_BUCKET = "product-photos";
export const PHOTO_MAX_PX = 1600;
export const THUMB_MAX_PX = 400;
export const PHOTO_JPEG_QUALITY = 0.85;
/** The bucket's limit per stored file (after resizing). */
export const PHOTO_STORED_MAX_BYTES = 5 * 1024 * 1024;
export const PHOTO_TYPES: readonly string[] = ["image/jpeg", "image/png", "image/webp"];
/** Original files larger than this are refused before resizing. */
export const PHOTO_INPUT_MAX_BYTES = 25 * 1024 * 1024;

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

/** "<vendorId>/<photoId>.jpg" and its thumbnail "<vendorId>/<photoId>-thumb.jpg". */
export function photoPaths(vendorId: string, photoId: string): { photo: string; thumb: string } {
  return { photo: `${vendorId}/${photoId}.jpg`, thumb: `${vendorId}/${photoId}-thumb.jpg` };
}

export function thumbPathFor(photoPath: string): string {
  return photoPath.replace(/\.jpg$/, "-thumb.jpg");
}

/** True only for a main photo path inside this vendor's folder. */
export function isVendorPhotoPath(path: string, vendorId: string): boolean {
  return new RegExp(`^${UUID}/${UUID}\\.jpg$`, "i").test(path) && path.startsWith(`${vendorId}/`);
}

/**
 * A product's photo paths, main photo first. Products saved by the first
 * product form have only photo_path, so it is the fallback.
 */
export function productPhotoPaths(
  rows: readonly { path: string; sort_order: number }[] | null,
  photoPath: string | null,
): string[] {
  if (rows && rows.length > 0) return [...rows].sort((a, b) => a.sort_order - b.sort_order).map((row) => row.path);
  return photoPath ? [photoPath] : [];
}

/**
 * Public URL of a photo in the public bucket.
 * Format from supabase-js getPublicUrl: <project>/storage/v1/object/public/<bucket>/<path>
 * Docs: https://supabase.com/docs/reference/javascript/file-buckets-getpublicurl
 */
export function publicPhotoUrl(supabaseUrl: string, path: string): string {
  const encoded = path.split("/").map(encodeURIComponent).join("/");
  return `${supabaseUrl.replace(/\/$/, "")}/storage/v1/object/public/${PHOTO_BUCKET}/${encoded}`;
}

/** Scale (width, height) to fit inside max x max, never enlarging. Whole pixels. */
export function fitWithin(width: number, height: number, max: number): { width: number; height: number } {
  if (width <= 0 || height <= 0) throw new RangeError("Image has no size");
  const scale = Math.min(1, max / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** A copy of `items` with the one at `from` moved to `to`. */
export function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
  const next = [...items];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}
