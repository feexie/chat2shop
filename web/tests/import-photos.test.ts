// @vitest-environment node
// (Node's File can be read in pieces, like a browser's; jsdom's cannot.)
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, vi } from "vitest";
import { matchPhotos } from "@/lib/import/match-photos";
import { ZIP_MAX_BYTES, isPhotoEntry, photoKey, photoType, readPhotoZip, type PhotoZip } from "@/lib/import/photo-zip";
import { readAndCheck } from "@/lib/import/read-and-check";

const { fake } = vi.hoisted(() => ({ fake: { entries: null as unknown[] | null } }));
vi.mock("unzipit", async (original) => {
  const real = await original<typeof import("unzipit")>();
  return { ...real, unzipRaw: (file: File) => (fake.entries ? { entries: fake.entries } : real.unzipRaw(file)) };
});

// Made-up files; the pictures are 8 x 6 pixels.
const fixture = (name: string) => new File([readFileSync(join(__dirname, "fixtures/import", name))], name);

async function openZip(name: string): Promise<PhotoZip> {
  const result = await readPhotoZip(fixture(name));
  if (!result.ok) throw new Error(result.error);
  return result.photos;
}

async function sheet() {
  const result = await readAndCheck({
    file: fixture("with-photos.csv"),
    industry: "retail_food",
    existing: { categories: ["Gowns"], products: [] },
  });
  if (!result.ok) throw new Error(result.error);
  return result.preview;
}

test("names are compared without folder, case or outer spaces", () => {
  expect(photoKey("Shop/Photos/ Gown.JPG ")).toBe("gown.jpg");
  expect(photoKey("shop\\gown.jpg")).toBe("gown.jpg");
  expect(photoKey("cafe\u0301.jpg")).toBe(photoKey("café.jpg"));
  expect(photoKey("gown.jpeg")).not.toBe(photoKey("gown.jpg"));
});

test("only photos count: no folders, other files or hidden Mac copies", () => {
  expect(["a.jpg", "x/b.JPEG", "c.png", "d.webp"].every(isPhotoEntry)).toBe(true);
  expect(["x/", "a.txt", "a.heic", "__MACOSX/a.jpg", "x/__MACOSX/a.jpg", "._a.jpg", "x/._a.jpg"].some(isPhotoEntry)).toBe(false);
});

test("a photo is known by its content", async () => {
  const photos = await openZip("photos-valid.zip");
  expect([...photos.keys()]).toEqual(["gown.jpg", "gown-back.png", "shoes.webp", "not-used.jpg", "renamed.jpg"]);
  expect(photos.get("renamed.jpg")?.problem).toBe("renamed.jpg is damaged or is not a JPG, PNG or WebP photo");
  const types = await Promise.all(["gown.jpg", "gown-back.png", "shoes.webp"].map(async (key) => (await photos.get(key)!.open()).type));
  expect(types).toEqual(["image/jpeg", "image/png", "image/webp"]);
  const gown = await photos.get("gown.jpg")!.open();
  expect(gown.name).toBe("Gown.JPG");
  expect(photoType(new Uint8Array(await gown.arrayBuffer()))).toBe("image/jpeg");
});

test("the same name in two folders is an error on the ZIP", async () => {
  const result = await readPhotoZip(fixture("photos-duplicate.zip"));
  expect(result).toMatchObject({ ok: false, error: expect.stringMatching(/same name twice: x\.jpg\. Rename/) });
});

test("Mac extras in the ZIP are ignored, not counted as the same name", async () => {
  expect([...(await openZip("photos-macosx.zip")).keys()]).toEqual(["gown.jpg"]);
});

test("photos are matched to rows; missing and unreadable ones are warnings", async () => {
  const matched = matchPhotos(await sheet(), await openZip("photos-valid.zip"));
  expect(matched.rows.map(({ status, found }) => [status, found])).toEqual([
    ["ok", ["gown.jpg", "GOWN-BACK.png"]],
    ["warning", ["shoes.webp"]],
    ["warning", []],
    ["error", []],
  ]);
  expect(matched.rows[1].notes).toEqual([
    { cell: null, message: "missing.jpg not found in the ZIP; the product will be saved without it." },
  ]);
  expect(matched.rows[2].notes[0].message).toBe(
    "renamed.jpg is damaged or is not a JPG, PNG or WebP photo; the product will be saved without it.",
  );
  expect(matched.counts).toEqual({ ok: 1, warning: 2, error: 1, skipped: 0 });
  expect(matched.unused).toEqual([]); // not-used.jpg is named, on the row with an error
});

test("photos that no row names are listed", async () => {
  const preview = await sheet();
  const matched = matchPhotos({ ...preview, rows: preview.rows.slice(0, 1) }, await openZip("photos-valid.zip"));
  expect(matched.unused).toEqual(["shoes.webp", "not-used.jpg", "renamed.jpg"]);
});

test("without a ZIP, rows that name photos get a warning", async () => {
  const matched = matchPhotos(await sheet(), null);
  expect(matched.counts).toEqual({ ok: 0, warning: 3, error: 1, skipped: 0 });
  expect(matched.rows[0].notes[0].message).toMatch(/Choose your photos ZIP in step 3/);
});

test("ZIP limits and files that are not a ZIP", async () => {
  const error = async (file: File) => {
    const result = await readPhotoZip(file);
    return result.ok ? "accepted" : result.error;
  };
  expect(await error(new File(["x"], "a.rar"))).toMatch(/not a ZIP file/);
  expect(await error(new File(["not a zip"], "a.zip"))).toMatch(/could not open this ZIP/);
  expect(await error(new File([new Uint8Array(ZIP_MAX_BYTES + 1)], "a.zip"))).toMatch(/over 50 MB/);

  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
  const entry = (name: string, more = {}) => ({
    name, size: 12, encrypted: false, stream: async () => new Blob([jpeg]).stream(), blob: async () => new Blob([jpeg]), ...more,
  });
  const many = (n: number) => Array.from({ length: n }, (_, i) => entry(`${i}.jpg`));
  try {
    fake.entries = many(600);
    expect(await error(new File(["x"], "a.zip"))).toBe("accepted");
    fake.entries = many(601);
    expect(await error(new File(["x"], "a.zip"))).toMatch(/has 601 photos\. One ZIP can have up to 600/);
    fake.entries = [entry("a.jpg", { encrypted: true })];
    expect(await error(new File(["x"], "a.zip"))).toMatch(/has a password/);
    fake.entries = [entry("notes.txt")];
    expect(await error(new File(["x"], "a.zip"))).toMatch(/no JPG, PNG or WebP photos/);

    // Over 25 MB: known from the list of files, so it is never unpacked.
    const stream = vi.fn();
    fake.entries = [entry("big.jpg", { size: 25 * 1024 * 1024 + 1, stream })];
    const result = await readPhotoZip(new File(["x"], "a.zip"));
    expect(result.ok && result.photos.get("big.jpg")?.problem).toBe("big.jpg is too large (over 25 MB)");
    expect(stream).not.toHaveBeenCalled();
  } finally {
    fake.entries = null;
  }
});
