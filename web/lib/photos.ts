// Product photo paths and sizes. Safe in the browser and on the server.
// Bucket and policies: supabase/migrations/003_product_photos.sql.

export const PHOTO_BUCKET = "product-photos";
export const PHOTO_MAX_PX = 1600;
export const THUMB_MAX_PX = 400;
export const PHOTO_JPEG_QUALITY = 0.85;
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
