import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { TenantConfig, Tier } from "./types";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyClient = SupabaseClient<any, any, any>;

function rowToConfig(row: Record<string, unknown>): TenantConfig {
  return {
    institutionId: row["institution_id"] as string,
    wahaSessionId: (row["waha_session_id"] as string | null) ?? null,
    wahaPhone: (row["waha_phone"] as string | null) ?? null,
    wahaStatus: (row["waha_status"] as TenantConfig["wahaStatus"]) ?? "disconnected",
    wahaLastActive: (row["waha_last_active"] as string | null) ?? null,
    googleDriveToken: (row["google_drive_token"] as string | null) ?? null,
    googleDriveFolderId: (row["google_drive_folder_id"] as string | null) ?? null,
    googleDriveConnected: (row["google_drive_connected"] as boolean) ?? false,
    hermesProfileId: (row["hermes_profile_id"] as string | null) ?? null,
    hermesStatus: (row["hermes_status"] as TenantConfig["hermesStatus"]) ?? "inactive",
    aiProvider: (row["ai_provider"] as TenantConfig["aiProvider"]) ?? "platform",
    aiApiKey: (row["ai_api_key"] as string | null) ?? null,
    tier: (row["tier"] as Tier) ?? "free",
    onboardingComplete: (row["onboarding_complete"] as boolean) ?? true,
  };
}

export async function getTenantConfig(
  supabase: AnyClient,
  institutionId: string
): Promise<TenantConfig | null> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any)
    .from("tenant_config")
    .select("*")
    .eq("institution_id", institutionId)
    .single();

  if (error || !data) return null;
  return rowToConfig(data as Record<string, unknown>);
}

export async function createTenantConfig(
  supabase: AnyClient,
  institutionId: string,
  tier: Tier = "free",
  onboardingComplete = true
): Promise<TenantConfig> {
  const insert = {
    institution_id: institutionId,
    tier,
    waha_status: "disconnected",
    hermes_status: "inactive",
    ai_provider: "platform",
    google_drive_connected: false,
    onboarding_complete: onboardingComplete,
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any)
    .from("tenant_config")
    .insert(insert)
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(`Failed to create tenant config: ${error?.message ?? "unknown error"}`);
  }

  return rowToConfig(data as Record<string, unknown>);
}

export async function updateTenantConfig(
  supabase: AnyClient,
  institutionId: string,
  updates: Partial<TenantConfig>
): Promise<void> {
  // Map camelCase interface keys to snake_case DB columns
  const dbUpdates: Record<string, unknown> = {};

  if (updates.wahaSessionId !== undefined) dbUpdates["waha_session_id"] = updates.wahaSessionId;
  if (updates.wahaPhone !== undefined) dbUpdates["waha_phone"] = updates.wahaPhone;
  if (updates.wahaStatus !== undefined) dbUpdates["waha_status"] = updates.wahaStatus;
  if (updates.wahaLastActive !== undefined) dbUpdates["waha_last_active"] = updates.wahaLastActive;
  if (updates.googleDriveToken !== undefined) dbUpdates["google_drive_token"] = updates.googleDriveToken;
  if (updates.googleDriveFolderId !== undefined)
    dbUpdates["google_drive_folder_id"] = updates.googleDriveFolderId;
  if (updates.googleDriveConnected !== undefined)
    dbUpdates["google_drive_connected"] = updates.googleDriveConnected;
  if (updates.hermesProfileId !== undefined) dbUpdates["hermes_profile_id"] = updates.hermesProfileId;
  if (updates.hermesStatus !== undefined) dbUpdates["hermes_status"] = updates.hermesStatus;
  if (updates.aiProvider !== undefined) dbUpdates["ai_provider"] = updates.aiProvider;
  if (updates.aiApiKey !== undefined) dbUpdates["ai_api_key"] = updates.aiApiKey;
  if (updates.tier !== undefined) dbUpdates["tier"] = updates.tier;
  if (updates.onboardingComplete !== undefined)
    dbUpdates["onboarding_complete"] = updates.onboardingComplete;

  if (Object.keys(dbUpdates).length === 0) return;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error } = await (supabase as any)
    .from("tenant_config")
    .update(dbUpdates)
    .eq("institution_id", institutionId);

  if (error) {
    throw new Error(`Failed to update tenant config: ${error.message}`);
  }
}
