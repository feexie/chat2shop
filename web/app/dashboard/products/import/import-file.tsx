"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import { FormMessage } from "@/components/form";
import { IMPORT_MAX_ROWS } from "@/lib/import/columns";
import { matchPhotos, type MatchedPreview } from "@/lib/import/match-photos";
import { ZIP_MAX_IMAGES, readPhotoZip, type PhotoZip } from "@/lib/import/photo-zip";
import type { ExistingCatalogue, Preview } from "@/lib/import/preview";
import { previewFile } from "@/lib/import/preview-file";
import { saveImport, type ImportProgress, type ImportReport } from "@/lib/import/save-import";
import { buildTemplateFile, templateFileName } from "@/lib/import/template-file";
import type { Industry } from "@/lib/industry-templates";
import { ImportPreview } from "./import-preview";
import { ImportReportView } from "./import-report";
import { saveBatch } from "./save-batch";
import { photoFromZip } from "./send-photo";

// Some Android phones offer files by type and not by name, so both are listed.
const SHEET_TYPES = [
  ".xlsx",
  ".csv",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "text/csv",
  "text/comma-separated-values",
].join(",");
const ZIP_TYPES = ".zip,application/zip,application/x-zip-compressed";

const card = "flex flex-col gap-3 rounded-2xl border border-line bg-white p-4 sm:p-5";

type Chosen<T> =
  | { step: "none" }
  | { step: "reading"; fileName: string }
  | { step: "failed"; fileName: string; error: string }
  | { step: "ready"; fileName: string; value: T };
const NONE = { step: "none" } as const;

/** "products.xlsx: 12 ready, 1 with a note, 2 cannot be saved, 3 skipped." */
function summary({ counts }: MatchedPreview): string {
  return `${counts.ok} ready, ${counts.warning} with a note, ${counts.error} cannot be saved, ${counts.skipped} skipped.`;
}

/** Read a chosen file into state. A slow file never replaces one chosen after it. */
function useChosenFile<T>(read: (file: File) => Promise<{ ok: true; value: T } | { ok: false; error: string }>) {
  const [chosen, setChosen] = useState<Chosen<T>>(NONE);
  const latest = useRef(0);

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = ""; // so the same file can be chosen again after a fix
    if (!file) return;
    const turn = ++latest.current;
    const fileName = file.name;
    setChosen({ step: "reading", fileName });
    const result = await read(file);
    if (turn !== latest.current) return;
    setChosen(
      result.ok
        ? { step: "ready", fileName, value: result.value }
        : { step: "failed", fileName, error: result.error },
    );
  }
  return { chosen, choose, clear: () => setChosen(NONE) };
}

function FileSection({
  id,
  title,
  hint,
  button,
  accept,
  chosen,
  status,
  disabled,
  onChoose,
}: {
  id: string;
  title: string;
  hint: ReactNode;
  button: string;
  accept: string;
  chosen: Chosen<unknown>;
  /** Shown once the file is ready. */
  status: string;
  disabled: boolean;
  onChoose: (event: ChangeEvent<HTMLInputElement>) => void;
}) {
  return (
    <section className={card} aria-labelledby={id}>
      <h2 id={id} className="text-lg font-bold">
        {title}
      </h2>
      <p id={`${id}-hint`} className="text-sm text-gray-600">
        {hint}
      </p>
      {/* The input covers the label invisibly, so a tap, Tab and a screen reader all reach the real control. */}
      <label className="relative flex min-h-11 cursor-pointer items-center justify-center rounded-xl bg-brand px-4 font-semibold text-white focus-within:ring-2 focus-within:ring-brand/40 focus-within:ring-offset-2 hover:bg-brand-dark has-disabled:cursor-default has-disabled:opacity-50">
        {button}
        <input
          type="file"
          accept={accept}
          onChange={onChoose}
          disabled={disabled}
          aria-describedby={`${id}-hint`}
          className="absolute inset-0 size-full cursor-pointer opacity-0 disabled:cursor-default"
        />
      </label>
      <p role="status" className="text-sm break-words text-gray-700 empty:hidden">
        {chosen.step === "reading" && `Reading ${chosen.fileName}…`}
        {chosen.step === "ready" && `${chosen.fileName}: ${status}`}
      </p>
      {chosen.step === "failed" && (
        <FormMessage tone="error">
          <span className="block font-semibold break-words">{chosen.fileName}</span>
          {chosen.error}
        </FormMessage>
      )}
    </section>
  );
}

/**
 * Template download, the filled file, the photos ZIP, the preview, and saving.
 * Files are read in the browser and kept only in this component: nothing is
 * sent before the vendor taps Save, and reloading the page clears everything.
 */
export function ImportFile({
  vendorId,
  industry,
  industryLabel,
  existing,
}: {
  vendorId: string;
  industry: Industry;
  industryLabel: string;
  existing: ExistingCatalogue;
}) {
  const sheet = useChosenFile<Preview>(async (file) => {
    const result = await previewFile({ file, industry, existing });
    return result.ok ? { ok: true, value: result.preview } : result;
  });
  const zip = useChosenFile<PhotoZip>(async (file) => {
    const result = await readPhotoZip(file);
    return result.ok ? { ok: true, value: result.photos } : result;
  });
  const [download, setDownload] = useState<"idle" | "busy" | "failed">("idle");
  const [progress, setProgress] = useState<ImportProgress | null>(null);
  const [done, setDone] = useState<{ report: ImportReport; skippedBefore: number } | null>(null);
  const saving = useRef(false); // stops a second tap before the button is drawn as disabled

  const photos = zip.chosen.step === "ready" ? zip.chosen.value : null;
  const preview = sheet.chosen.step === "ready" ? sheet.chosen.value : null;
  const matched = useMemo(() => preview && matchPhotos(preview, photos), [preview, photos]);

  // Leaving in the middle would stop the import, so the browser asks first.
  const busy = progress !== null;
  useEffect(() => {
    if (!busy) return;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [busy]);

  async function downloadTemplate() {
    setDownload("busy");
    try {
      const url = URL.createObjectURL(await buildTemplateFile(industry));
      const link = document.createElement("a");
      link.href = url;
      link.download = templateFileName(industry);
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000); // iPhones read the file after the click returns
      setDownload("idle");
    } catch {
      setDownload("failed");
    }
  }

  async function save() {
    if (!matched || saving.current) return;
    saving.current = true;
    const report = await saveImport(matched.rows, {
      preparePhoto: async (name) => (photos ? photoFromZip(photos, name, vendorId) : `${name} not found in the ZIP`),
      saveBatch,
      onProgress: setProgress,
    });
    // Paths hold only random ids, so they are safe to log. Clean-up is a later task.
    if (report.leftoverFiles.length > 0) console.warn("import: photo files without a product", report.leftoverFiles);
    setDone({ report, skippedBefore: matched.counts.skipped });
    setProgress(null);
    saving.current = false;
  }

  function restart() {
    sheet.clear();
    zip.clear();
    setDone(null);
  }

  if (done) return <ImportReportView {...done} onRestart={restart} />;

  return (
    <>
      <section className={card} aria-labelledby="import-template">
        <h2 id="import-template" className="text-lg font-bold">
          1. Get the Excel file
        </h2>
        <p className="text-sm text-gray-600">
          It has the right columns for <strong>{industryLabel}</strong>, two examples and instructions. Not what you
          sell?{" "}
          <Link href="/dashboard/settings" className="font-semibold text-brand">
            Change it in Settings
          </Link>
          .
        </p>
        <button
          type="button"
          onClick={downloadTemplate}
          disabled={download === "busy"}
          className="min-h-11 rounded-xl border border-line bg-white px-4 font-semibold hover:bg-cream disabled:opacity-60"
        >
          {download === "busy" ? "Making the file…" : "Download the Excel file"}
        </button>
        {download === "failed" && (
          <FormMessage tone="error">We could not make the file. Check your connection and try again.</FormMessage>
        )}
      </section>

      <FileSection
        id="import-upload"
        title="2. Choose your filled file"
        hint={`Excel (.xlsx) or CSV, up to 5 MB and ${IMPORT_MAX_ROWS} products. Nothing is sent until you tap Save.`}
        button={sheet.chosen.step === "none" ? "Choose a file" : "Choose another file"}
        accept={SHEET_TYPES}
        chosen={sheet.chosen}
        status={matched ? summary(matched) : ""}
        disabled={busy}
        onChoose={sheet.choose}
      />

      <FileSection
        id="import-photos"
        title="3. Photos (ZIP), optional"
        hint={`One .zip file with the photos named in your file, up to 50 MB and ${ZIP_MAX_IMAGES} photos. JPG, PNG or WebP. Folders do not matter.`}
        button={zip.chosen.step === "none" ? "Choose a ZIP" : "Choose another ZIP"}
        accept={ZIP_TYPES}
        chosen={zip.chosen}
        status={photos ? `${photos.size} ${photos.size === 1 ? "photo" : "photos"}.` : ""}
        disabled={busy}
        onChoose={zip.choose}
      />

      {matched && (
        <ImportPreview
          preview={matched}
          hasZip={photos !== null}
          loading={zip.chosen.step === "reading"}
          progress={progress}
          onSave={save}
        />
      )}
    </>
  );
}
