// Browser-only: shrink a photo from the phone camera or gallery to JPEG.
import { PHOTO_JPEG_QUALITY, fitWithin } from "@/lib/photos";

/**
 * Decode `file`, scale it to fit within `max` px and return a JPEG.
 * createImageBitmap applies the photo's EXIF rotation ("from-image" is the
 * default), so portrait phone photos stay upright. Transparent areas (PNG)
 * become white instead of black.
 */
export async function resizeToJpeg(file: Blob, max: number): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const canvas = document.createElement("canvas");
  try {
    const { width, height } = fitWithin(bitmap.width, bitmap.height, max);
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas is not available");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, 0, 0, width, height);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error("Could not encode the photo"))),
        "image/jpeg",
        PHOTO_JPEG_QUALITY,
      ),
    );
  } finally {
    bitmap.close();
    // Free the pixels now: browsers clear old canvases late, and iPhones limit their total.
    canvas.width = canvas.height = 0;
  }
}
