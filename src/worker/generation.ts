import type { SupabaseClient } from "@supabase/supabase-js";
import { loadAiConfig, modelsForRole } from "@/lib/ai/config.server";
import { evaluateAccess, monthlyInstitutionTokens } from "@/lib/generation/access";
import { isRole, type Role } from "@/lib/rbac/roles";
import { providerFor } from "@/lib/ai";
import { GenError, advanceTextbook, planTextbook, type GenDeps } from "@/lib/generation/engine";
import { supabaseStore } from "@/lib/generation/supabase-store";
import { log } from "@/lib/log";
import { generationJobSchema, type GenerationJobData } from "@/lib/queue/jobs";
import type { Database } from "@/lib/supabase/database.types";

/** Run a planning or generation job. Re-checks that the textbook belongs to the job's institution. */
export async function processGeneration(db: SupabaseClient<Database>, raw: GenerationJobData): Promise<{ outcome: string }> {
  const job = generationJobSchema.parse(raw);
  const store = supabaseStore(db);
  const book = await store.getTextbook(job.textbookId);
  if (!book || book.institution_id !== job.institutionId) throw new Error("Textbook not found for institution");

  // Re-authorise at run time (the worker holds the service role and runs long after the request): the owner must still be
  // a member allowed to use agents, still own the project, and the model must be allowed for their role (TB-2/TB-4).
  const { data: membership } = await db.from("memberships").select("role").eq("institution_id", book.institution_id).eq("user_id", book.created_by).maybeSingle();
  const role: Role | null = membership && isRole(membership.role) ? membership.role : null;
  const { data: project } = await db.from("academic_projects").select("id").eq("id", book.project_id).eq("institution_id", book.institution_id).eq("created_by", book.created_by).maybeSingle();
  const config = await loadAiConfig(db, book.institution_id);
  const denied = evaluateAccess({ role, projectOwned: Boolean(project), modelKey: book.model, allowedModelKeys: role ? modelsForRole(config, role).map((m) => m.key) : [] });
  if (denied) {
    await store.patchTextbook(book.id, { status: book.blueprint ? "partial" : "failed", status_detail: denied });
    log.warn("generation.access_denied", { textbookId: book.id, reason: denied });
    return { outcome: "denied" };
  }

  const deps: GenDeps = {
    store,
    institutionTokenCap: monthlyInstitutionTokens(),
    log: { info: (m, c) => log.info(m, c as Record<string, unknown>), warn: (m, c) => log.warn(m, c as Record<string, unknown>), error: (m, c) => log.error(m, c as Record<string, unknown>) },
    async provider(b) {
      // The institution's own (decrypted) key and model list, exactly as the chat uses (service role: no user session here).
      const fresh = await loadAiConfig(db, b.institution_id);
      if (!fresh.models.some((m) => m.key === b.model)) {
        throw new GenError("The model chosen for this textbook is not available any more. Choose another model in the Model menu or reconnect the provider in Settings → AI.", false);
      }
      return providerFor(fresh, b.model);
    },
  };
  if (job.action === "plan") {
    await planTextbook(deps, job.textbookId);
    return { outcome: "planned" };
  }
  const result = await advanceTextbook(deps, job.textbookId, { chapterId: job.chapterId });
  return { outcome: result.outcome };
}
