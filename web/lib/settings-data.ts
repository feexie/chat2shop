import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { ConnectionStatus, VendorSettingsRow } from "@/lib/settings";

export type Connections = {
  whatsapp: ConnectionStatus;
  instagram: ConnectionStatus;
  messenger: ConnectionStatus;
  opay: ConnectionStatus;
};

/**
 * The signed-in vendor's settings and connection statuses. RLS limits every
 * row to this vendor; channel and gateway accounts are read-only here (api/
 * writes them in later tasks).
 */
export async function loadSettings(vendorId: string): Promise<{ row: VendorSettingsRow; connections: Connections }> {
  const supabase = await createClient();
  const [vendor, channels, gateways] = await Promise.all([
    supabase
      .from("vendors")
      .select("business_name, industry, reply_mode, business_hours, delivery_note, low_stock_threshold")
      .eq("id", vendorId)
      .single(),
    supabase.from("channel_accounts").select("channel, status"),
    supabase.from("gateway_accounts").select("gateway, status"),
  ]);
  if (vendor.error) throw new Error(`Could not load settings: ${vendor.error.message}`);
  if (channels.error) throw new Error(`Could not load channels: ${channels.error.message}`);
  if (gateways.error) throw new Error(`Could not load payment accounts: ${gateways.error.message}`);

  const connections: Connections = {
    whatsapp: "not_connected",
    instagram: "not_connected",
    messenger: "not_connected",
    opay: "not_connected",
  };
  for (const row of channels.data ?? []) {
    const channel = row.channel as keyof Connections;
    // One account per channel in the pilot; "connected" wins if there are several.
    if (channel in connections && connections[channel] !== "connected") {
      connections[channel] = row.status as ConnectionStatus;
    }
  }
  for (const row of gateways.data ?? []) {
    if (row.gateway === "opay") connections.opay = row.status as ConnectionStatus;
  }
  return { row: vendor.data as VendorSettingsRow, connections };
}
