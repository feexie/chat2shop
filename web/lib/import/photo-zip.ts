// The ZIP of photos, read in the browser. unzipit reads the list of files at
// the end of the ZIP, then one file at a time from the phone's storage, so the
// whole ZIP is never in memory. Docs: https://greggman.github.io/unzipit/

import type { ZipEntry } from "unzipit";
import { PHOTO_INPUT_MAX_BYTES } from "@/lib/photos";

export const ZIP_MAX_BYTES = 50 * 1024 * 1024;
export const ZIP_MAX_IMAGES = 600;

export type ZipPhoto = {
  /** File name without its folder, as written in the ZIP. */
  name: string;
  /** Why it cannot be used, or null. */
  problem: string | null;
  /** Unpacks this photo only. */
  open: () => Promise<File>;
};

/** Photos by photoKey(name). */
export type PhotoZip = Map<string, ZipPhoto>;
export type ZipResult = { ok: true; photos: PhotoZip } | { ok: false; error: string };

const IMAGE = /\.(jpe?g|png|webp)$/i;

const baseName = (path: string) => (path.split(/[\\/]/).pop() ?? "").trim();

/** How names in the sheet and in the ZIP are compared: no folder, no outer spaces, any case. */
export function photoKey(path: string): string {
  return baseName(path).normalize("NFC").toLowerCase(); // Macs write é as two characters
}

/** A photo the import could use: not a folder, another file type, or a hidden copy that Macs add. */
export function isPhotoEntry(path: string): boolean {
  return IMAGE.test(baseName(path)) && !baseName(path).startsWith("._") && !/(^|[\\/])__MACOSX[\\/]/i.test(path);
}

/** The photo type from the first 12 bytes, or null. A renamed iPhone HEIC photo is null. */
export function photoType(bytes: Uint8Array): string | null {
  const text = String.fromCharCode(...bytes.subarray(0, 12));
  if (text.startsWith("\xff\xd8\xff")) return "image/jpeg";
  if (text.startsWith("\x89PNG\r\n\x1a\n")) return "image/png";
  if (text.startsWith("RIFF") && text.slice(8, 12) === "WEBP") return "image/webp";
  return null;
}

/** The first bytes of a file in the ZIP, without unpacking the rest. */
async function firstBytes(entry: ZipEntry): Promise<Uint8Array> {
  const reader = (await entry.stream({ chunkSize: 4096 })).getReader();
  const start = new Uint8Array(12);
  let length = 0;
  try {
    while (length < start.length) {
      const { done, value } = await reader.read();
      if (done) break;
      const part = value.subarray(0, start.length - length);
      start.set(part, length);
      length += part.length;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  return start.subarray(0, length);
}

export async function readPhotoZip(file: File): Promise<ZipResult> {
  const fail = (error: string): ZipResult => ({ ok: false, error });
  if (!/\.zip$/i.test(file.name)) return fail("This is not a ZIP file. Put your photos in one .zip file and choose that.");
  if (file.size > ZIP_MAX_BYTES) {
    return fail("This ZIP is over 50 MB. Use smaller photos, or split your products into two files, each with its own ZIP.");
  }

  let entries: ZipEntry[];
  try {
    const { unzipRaw } = await import("unzipit"); // loaded only when a ZIP is chosen
    entries = (await unzipRaw(file)).entries.filter((entry) => isPhotoEntry(entry.name));
  } catch {
    return fail("We could not open this ZIP. It may be damaged. Make it again and try once more.");
  }
  if (entries.length === 0) return fail("There are no JPG, PNG or WebP photos in this ZIP.");
  if (entries.length > ZIP_MAX_IMAGES) {
    return fail(`This ZIP has ${entries.length} photos. One ZIP can have up to ${ZIP_MAX_IMAGES}, so split it.`);
  }
  if (entries.some((entry) => entry.encrypted)) return fail("This ZIP has a password. Make it again without one.");

  const names = new Map<string, string>();
  const twice = new Set<string>();
  for (const { name } of entries) {
    const key = photoKey(name);
    if (names.has(key)) twice.add(names.get(key)!);
    else names.set(key, baseName(name));
  }
  if (twice.size > 0) {
    const listed = [...twice].slice(0, 5).join(", ");
    const more = twice.size > 5 ? ` and ${twice.size - 5} more` : "";
    return fail(`The ZIP has the same name twice: ${listed}${more}. Rename one of each, also in your file, and make the ZIP again.`);
  }

  const photos: PhotoZip = new Map();
  for (const entry of entries) {
    const name = baseName(entry.name);
    let problem: string | null = null;
    let type: string | null = null;
    if (entry.size > PHOTO_INPUT_MAX_BYTES) problem = `${name} is too large (over 25 MB)`;
    else {
      type = await firstBytes(entry).then(photoType, () => null);
      if (!type) problem = `${name} is damaged or is not a JPG, PNG or WebP photo`;
    }
    photos.set(photoKey(name), {
      name,
      problem,
      open: async () => new File([await entry.blob(type ?? undefined)], name, { type: type ?? "" }),
    });
  }
  return { ok: true, photos };
}
