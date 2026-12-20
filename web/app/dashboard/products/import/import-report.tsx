import Link from "next/link";
import { useEffect, useRef } from "react";
import type { ImportReport } from "@/lib/import/save-import";

const card = "flex flex-col gap-2 rounded-2xl border border-line bg-white p-4 text-sm";

function RowList({ title, rows }: { title: string; rows: { row: number; name: string; reason?: string }[] }) {
  if (rows.length === 0) return null;
  return (
    <section className={card}>
      <h3 className="text-base font-bold">{title}</h3>
      <ul className="flex flex-col gap-1.5">
        {rows.map(({ row, name, reason }, i) => (
          <li key={i} className="break-words">
            <strong>
              Row {row}: {name}
            </strong>
            {reason && <span className="block text-gray-700">{reason}</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** What happened, after Save. `skippedBefore` were already marked Skipped in the preview. */
export function ImportReportView({
  report,
  skippedBefore,
  onRestart,
}: {
  report: ImportReport;
  skippedBefore: number;
  onRestart: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []); // the Save button is gone, so a screen reader starts here

  const { saved, skipped, failed, photoProblems, leftoverFiles } = report;
  const counts: [string, number][] = [
    ["Saved", saved.length],
    ["Skipped", skipped.length + skippedBefore],
    ["Failed", failed.length],
  ];
  return (
    <section aria-labelledby="import-report" className="flex flex-col gap-4">
      <h2 id="import-report" ref={heading} tabIndex={-1} className="text-lg font-bold focus:outline-none">
        {failed.length === 0 ? "Import finished" : "Import finished, but some products were not saved"}
      </h2>
      <dl className="grid grid-cols-3 gap-2">
        {counts.map(([label, count]) => (
          <div key={label} className="flex flex-col-reverse rounded-xl border border-line bg-white px-1 py-2 text-center">
            <dt className="text-xs font-semibold">{label}</dt>
            <dd className="text-xl font-bold">{count}</dd>
          </div>
        ))}
      </dl>
      {failed.length > 0 && (
        <p className="text-sm text-gray-700">
          To try these again, import the same file and ZIP once more. Products that were saved are skipped, so nothing is
          added twice.
        </p>
      )}
      <RowList title="Not saved" rows={failed} />
      <RowList title="Saved without a photo" rows={photoProblems} />
      <RowList title="Skipped: already in your catalogue" rows={skipped} />
      {leftoverFiles.length > 0 && (
        <details className={card}>
          <summary className="cursor-pointer font-semibold">
            For support: {leftoverFiles.length} photo files were sent for products that were not saved
          </summary>
          <p>They take up space but buyers do not see them. Copy this list if you ask for help.</p>
          <ul className="text-xs break-all text-gray-600">
            {leftoverFiles.map((path) => (
              <li key={path}>{path}</li>
            ))}
          </ul>
        </details>
      )}
      <Link
        href="/dashboard/products"
        className="flex min-h-11 items-center justify-center rounded-xl bg-brand px-4 font-semibold text-white hover:bg-brand-dark"
      >
        See your products
      </Link>
      <button
        type="button"
        onClick={onRestart}
        className="min-h-11 rounded-xl border border-line bg-white px-4 font-semibold hover:bg-cream"
      >
        Import another file
      </button>
    </section>
  );
}
