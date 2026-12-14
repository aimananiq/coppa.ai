import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Channel, GenerationStatus } from "./types";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyClient = SupabaseClient<any, any, any>;

export interface StartGenerationEventInput {
  institutionId: string;
  userId: string;
  courseCode: string;
  courseName: string;
  channel: Channel;
  model: string | null;
}

export async function startGenerationEvent(
  supabase: AnyClient,
  input: StartGenerationEventInput
): Promise<string> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any)
    .from("generation_events")
    .insert({
      institution_id: input.institutionId,
      user_id: input.userId,
      course_code: input.courseCode,
      course_name: input.courseName,
      channel: input.channel,
      model: input.model,
      status: "started" satisfies GenerationStatus,
      documents_generated: 0,
      avg_quality_score: null,
      retries_used: 0,
      input_tokens: 0,
      output_tokens: 0,
      total_tokens: 0,
      cost_usd: 0,
      cost_myr: 0,
      duration_ms: null,
      drive_folder_url: null,
      started_at: new Date().toISOString(),
      completed_at: null,
    })
    .select("id")
    .single();

  if (error || !data) {
    throw new Error(`Failed to create generation event: ${error?.message ?? "unknown error"}`);
  }

  return (data as { id: string }).id;
}

export interface UpdateGenerationEventInput {
  status?: GenerationStatus;
  courseCode?: string;
  courseName?: string;
  documentsGenerated?: number;
  avgQualityScore?: number | null;
  retriesUsed?: number;
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  costUsd?: number;
  costMyr?: number;
  durationMs?: number | null;
  driveFolderUrl?: string | null;
  completedAt?: string | null;
}

export async function updateGenerationEvent(
  supabase: AnyClient,
  eventId: string,
  updates: UpdateGenerationEventInput
): Promise<void> {
  const dbUpdates: Record<string, unknown> = {};

  if (updates.status !== undefined) dbUpdates["status"] = updates.status;
  if (updates.courseCode !== undefined) dbUpdates["course_code"] = updates.courseCode;
  if (updates.courseName !== undefined) dbUpdates["course_name"] = updates.courseName;
  if (updates.documentsGenerated !== undefined) dbUpdates["documents_generated"] = updates.documentsGenerated;
  if (updates.avgQualityScore !== undefined) dbUpdates["avg_quality_score"] = updates.avgQualityScore;
  if (updates.retriesUsed !== undefined) dbUpdates["retries_used"] = updates.retriesUsed;
  if (updates.inputTokens !== undefined) dbUpdates["input_tokens"] = updates.inputTokens;
  if (updates.outputTokens !== undefined) dbUpdates["output_tokens"] = updates.outputTokens;
  if (updates.totalTokens !== undefined) dbUpdates["total_tokens"] = updates.totalTokens;
  if (updates.costUsd !== undefined) dbUpdates["cost_usd"] = updates.costUsd;
  if (updates.costMyr !== undefined) dbUpdates["cost_myr"] = updates.costMyr;
  if (updates.durationMs !== undefined) dbUpdates["duration_ms"] = updates.durationMs;
  if (updates.driveFolderUrl !== undefined) dbUpdates["drive_folder_url"] = updates.driveFolderUrl;
  if (updates.completedAt !== undefined) dbUpdates["completed_at"] = updates.completedAt;

  if (Object.keys(dbUpdates).length === 0) return;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error } = await (supabase as any)
    .from("generation_events")
    .update(dbUpdates)
    .eq("id", eventId);

  if (error) {
    throw new Error(`Failed to update generation event: ${error.message}`);
  }
}

export async function getMonthlyGenerationCount(
  supabase: AnyClient,
  institutionId: string
): Promise<number> {
  const startOfMonth = new Date();
  startOfMonth.setDate(1);
  startOfMonth.setHours(0, 0, 0, 0);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { count, error } = await (supabase as any)
    .from("generation_events")
    .select("id", { count: "exact", head: true })
    .eq("institution_id", institutionId)
    .eq("status", "completed")
    .gte("started_at", startOfMonth.toISOString());

  if (error) {
    throw new Error(`Failed to get monthly generation count: ${error.message}`);
  }

  return count ?? 0;
}
