import { CONNECTION_LABELS, type ConnectionStatus } from "@/lib/settings";
import type { Connections } from "@/lib/settings-data";

// Status only for now: connecting a channel comes in Phase 2 (A-tasks) and the
// payment gateway in P-06. No buttons, so nothing here pretends to work.

const TONES: Record<ConnectionStatus, string> = {
  connected: "bg-green-100 text-green-800",
  pending: "bg-amber-100 text-amber-800",
  not_connected: "bg-gray-100 text-gray-700",
  disconnected: "bg-gray-100 text-gray-700",
  error: "bg-red-100 text-red-800",
};

const ROWS: { key: keyof Connections; name: string; note: string }[] = [
  { key: "whatsapp", name: "WhatsApp", note: "Connect your WhatsApp Business number." },
  { key: "instagram", name: "Instagram", note: "Connect your Instagram business account." },
  { key: "messenger", name: "Facebook Messenger", note: "Connect your Facebook Page." },
  { key: "opay", name: "OPay", note: "Buyers pay into your own OPay merchant account. Chat2Shop never holds the money." },
];

export function ConnectionList({ connections }: { connections: Connections }) {
  return (
    <section aria-labelledby="connections-heading" className="flex flex-col gap-2">
      <h2 id="connections-heading" className="text-lg font-bold">
        Connections
      </h2>
      <ul className="flex flex-col divide-y divide-line rounded-2xl border border-line bg-white px-4">
        {ROWS.map((row) => {
          const status = connections[row.key];
          return (
            <li key={row.key} className="flex items-start justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="font-semibold">{row.name}</p>
                <p className="text-sm text-gray-600">{row.note}</p>
              </div>
              <span className={`shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-bold ${TONES[status]}`}>
                {CONNECTION_LABELS[status]}
              </span>
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-gray-500">Connecting channels and payments comes in a later update.</p>
    </section>
  );
}
