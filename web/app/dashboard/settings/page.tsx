import { Suspense } from "react";
import { requireVendor } from "@/lib/auth";
import { settingsFromRow } from "@/lib/settings";
import { loadSettings } from "@/lib/settings-data";
import { ConnectionList } from "./connections";
import { SettingsForm } from "./settings-form";

export default function SettingsPage() {
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold">Settings</h1>
        <p className="text-gray-600">How your assistant replies, when you are open, and what it tells buyers.</p>
      </div>
      <Suspense fallback={<p className="text-gray-500">Loading settings…</p>}>
        <Settings />
      </Suspense>
    </div>
  );
}

async function Settings() {
  const vendor = await requireVendor();
  const { row, connections } = await loadSettings(vendor.id);
  const { values, hoursSet } = settingsFromRow(row);
  return (
    <>
      <SettingsForm initial={values} hoursSet={hoursSet} />
      <ConnectionList connections={connections} />
    </>
  );
}
