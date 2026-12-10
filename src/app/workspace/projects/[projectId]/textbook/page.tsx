import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { TextbookStudio } from "@/components/textbook/textbook-studio";
import { loadAiConfig, modelsForRole } from "@/lib/ai/config.server";
import { toModelChoices } from "@/lib/ai/model-choices";
import { chooseModel } from "@/lib/ai/models";
import { requireMembership } from "@/lib/auth/dal";
import { can } from "@/lib/rbac/roles";
import { academicContextSchema, summariseContext } from "@/lib/projects/context";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Textbook Studio" };

export default async function TextbookStudioPage({ params }: PageProps<"/workspace/projects/[projectId]/textbook">) {
  const { projectId } = await params;
  if (!z.uuid().safeParse(projectId).success) notFound();
  const membership = await requireMembership();
  const supabase = await createClient();
  const { data: project } = await supabase.from("academic_projects").select("id, title, context").eq("id", projectId).eq("institution_id", membership.institutionId).maybeSingle();
  if (!project) notFound();
  const { data: books } = await supabase.from("textbooks").select("id, title, status").eq("project_id", project.id).order("created_at", { ascending: false }).limit(30);
  const config = await loadAiConfig(supabase, membership.institutionId);
  const models = modelsForRole(config, membership.role);
  const ctx = academicContextSchema.safeParse(project.context);
  const hasContext = ctx.success && Boolean(ctx.data.course?.name || ctx.data.topics?.length || ctx.data.clos?.length);

  return (
    <div className="mx-auto grid max-w-5xl gap-6 p-4 sm:p-8">
      <div>
        <Link href={`/workspace/agents/jebat?p=${project.id}`} className="text-sm text-primary hover:underline">
          ← Back to JARVIS Table 4
        </Link>
        <h1 className="mt-2 text-2xl font-semibold">Textbook Studio</h1>
        <p className="text-sm text-muted-foreground">
          {project.title}. Textbooks are generated in the background, section by section, with checkpoints. You can leave this page; completed
          sections are saved and generation can be resumed.
        </p>
      </div>
      <TextbookStudio
        projectId={project.id}
        books={(books ?? []).map((b) => ({ id: b.id, title: b.title, status: b.status }))}
        initialTextbookId={books?.[0]?.id ?? null}
        canGenerate={can(membership.role, "agents.use")}
        hasContext={hasContext}
        contextSummary={ctx.success ? summariseContext(ctx.data) : ""}
        models={toModelChoices(models)}
        defaultModel={chooseModel(models, null, config.defaultModel)}
      />
    </div>
  );
}
