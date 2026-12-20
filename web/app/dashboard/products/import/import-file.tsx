"use client";

import Link from "next/link";
import { useRef, useState, type ChangeEvent } from "react";
import { FormMessage } from "@/components/form";
import { IMPORT_MAX_ROWS } from "@/lib/import/columns";
import type { ExistingCatalogue, Preview } from "@/lib/import/preview";
import { previewFile } from "@/lib/import/preview-file";
import { buildTemplateFile, templateFileName } from "@/lib/import/template-file";
import type { Industry } from "@/lib/industry-templates";
import { ImportPreview } from "./import-preview";

// Some Android phones offer files by type and not by name, so both are listed.
const ACCEPT = [
  ".xlsx",
  ".csv",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "text/csv",
  "text/comma-separated-values",
].join(",");

const card = "flex flex-col gap-3 rounded-2xl border border-line bg-white p-4 sm:p-5";

type State =
  | { step: "choose" }
  | { step: "reading"; fileName: string }
  | { step: "failed"; fileName: string; error: string }
  | { step: "preview"; fileName: string; preview: Preview };

/** "12 ready, 1 with a note, 2 cannot be saved, 3 skipped." */
function summary({ counts }: Preview): string {
  return `${counts.ok} ready, ${counts.warning} with a note, ${counts.error} cannot be saved, ${counts.skipped} skipped.`;
}

/**
 * Template download, file choice and preview. The file is read in the browser
 * and the result lives only in this component's state: nothing is uploaded or
 * saved, and reloading the page clears it.
 */
export function ImportFile({
  industry,
  industryLabel,
  existing,
}: {
  industry: Industry;
  industryLabel: string;
  existing: ExistingCatalogue;
}) {
  const [state, setState] = useState<State>({ step: "choose" });
  const [download, setDownload] = useState<"idle" | "busy" | "failed">("idle");
  const latest = useRef(0); // a slow file must not replace one chosen after it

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

  async function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = ""; // so the same file can be chosen again after a fix
    if (!file) return;
    const turn = ++latest.current;
    const fileName = file.name;
    setState({ step: "reading", fileName });
    const result = await previewFile({ file, industry, existing });
    if (turn !== latest.current) return;
    setState(
      result.ok
        ? { step: "preview", fileName, preview: result.preview }
        : { step: "failed", fileName, error: result.error },
    );
  }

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

      <section className={card} aria-labelledby="import-upload">
        <h2 id="import-upload" className="text-lg font-bold">
          2. Choose your filled file
        </h2>
        <p id="import-limits" className="text-sm text-gray-600">
          Excel (.xlsx) or CSV, up to 5 MB and {IMPORT_MAX_ROWS} products. The file stays on your phone while you check
          it.
        </p>
        {/* The input covers the label invisibly, so a tap, Tab and a screen reader all reach the real control. */}
        <label className="relative flex min-h-11 cursor-pointer items-center justify-center rounded-xl bg-brand px-4 font-semibold text-white focus-within:ring-2 focus-within:ring-brand/40 focus-within:ring-offset-2 hover:bg-brand-dark">
          {state.step === "choose" ? "Choose a file" : "Choose another file"}
          <input
            type="file"
            accept={ACCEPT}
            onChange={chooseFile}
            aria-describedby="import-limits"
            className="absolute inset-0 size-full cursor-pointer opacity-0"
          />
        </label>
        <p role="status" className="text-sm break-words text-gray-700 empty:hidden">
          {state.step === "reading" && `Reading ${state.fileName}…`}
          {state.step === "preview" && `${state.fileName}: ${summary(state.preview)}`}
        </p>
        {state.step === "failed" && (
          <FormMessage tone="error">
            <span className="block font-semibold break-words">{state.fileName}</span>
            {state.error}
          </FormMessage>
        )}
      </section>

      {state.step === "preview" && <ImportPreview preview={state.preview} />}
    </>
  );
}
