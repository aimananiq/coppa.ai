import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { AgentAvatar } from "@/components/agents/agent-avatar";
import { ChatPanel, type UiMessage } from "@/components/chat/chat-panel";
import { ConversationHistory } from "@/components/chat/conversation-history";
import { getAgent, isAgentId } from "@/lib/agents/registry";
import { requireMembership } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { loadAiConfig, modelsForRole } from "@/lib/ai/config.server";
import { toModelChoices } from "@/lib/ai/model-choices";
import { chooseModel } from "@/lib/ai/models";
import { loadSkill } from "@/lib/agents/skills/loader.server";
import { can } from "@/lib/rbac/roles";

const storedFileSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  fileName: z.string(),
  format: z.enum(["pdf", "docx", "xlsx"]),
  sizeBytes: z.number(),
  pageCount: z.number().nullable(),
  documentType: z.string().nullable(),
});

function storedFiles(metadata: unknown) {
  const list = (metadata as { files?: unknown } | null)?.files;
  return Array.isArray(list) ? list.flatMap((f) => { const p = storedFileSchema.safeParse(f); return p.success ? [p.data] : []; }) : [];
}

function storedActivities(metadata: unknown) {
  const list = (metadata as { activities?: unknown } | null)?.activities;
  return Array.isArray(list) ? list.filter((a): a is string => typeof a === "string").map((label, i) => ({ id: `a${i}`, label, status: "done" as const })) : [];
}

function storedSources(metadata: unknown): Array<{ label: string; title: string }> {
  const list = (metadata as { sources?: unknown } | null)?.sources;
  return Array.isArray(list)
    ? list.flatMap((s) => (s && typeof s.label === "string" && typeof s.title === "string" ? [{ label: s.label, title: s.title }] : []))
    : [];
}

export async function generateMetadata({ params }: PageProps<"/workspace/agents/[agentId]">) {
  const { agentId } = await params;
  return { title: isAgentId(agentId) ? getAgent(agentId).codename : "Agent" };
}

export default async function AgentPage({ params, searchParams }: PageProps<"/workspace/agents/[agentId]">) {
  const { agentId } = await params;
  if (!isAgentId(agentId)) notFound();
  const agent = getAgent(agentId);
  const membership = await requireMembership();
  const sp = await searchParams;
  const requested = z.uuid().safeParse(sp.c);
  const supabase = await createClient();

  const { data: conversations } = await supabase
    .from("conversations")
    .select("id, title, updated_at, model, course:courses(id, code)")
    .eq("institution_id", membership.institutionId)
    .eq("agent_id", agentId)
    .order("updated_at", { ascending: false })
    .limit(20);

  let initial: UiMessage[] = [];
  let conversationId: string | null = null;
  const requestedCourse = z.uuid().safeParse(sp.course);
  let course: { id: string; code: string; name: string } | null = null;
  if (requested.success && conversations?.some((c) => c.id === requested.data)) {
    conversationId = requested.data;
    const convCourse = conversations.find((c) => c.id === requested.data)?.course;
    if (convCourse) {
      const { data } = await supabase.from("courses").select("id, code, name").eq("id", convCourse.id).maybeSingle();
      course = data;
    }
    const { data: msgs } = await supabase
      .from("messages")
      .select("id, role, content, agent_id, metadata")
      .eq("conversation_id", conversationId)
      .in("role", ["user", "assistant"])
      .order("created_at", { ascending: true });
    initial = (msgs ?? []).map((m) => ({
      id: m.id,
      role: m.role === "user" ? "user" : "assistant",
      content: m.content,
      agentId: m.agent_id && isAgentId(m.agent_id) ? m.agent_id : undefined,
      sources: storedSources(m.metadata),
      files: storedFiles(m.metadata),
      activities: storedActivities(m.metadata),
    }));
  }

  if (!conversationId && requestedCourse.success) {
    const { data } = await supabase
      .from("courses")
      .select("id, code, name")
      .eq("id", requestedCourse.data)
      .eq("institution_id", membership.institutionId)
      .maybeSingle();
    course = data;
  }

  const [loadedAi, skill] = await Promise.all([loadAiConfig(supabase, membership.institutionId), loadSkill(agent.id)]);
  const aiConfig = { ...loadedAi, models: modelsForRole(loadedAi, membership.role) };
  const models = toModelChoices(aiConfig.models);
  const conversationModel = conversationId ? (conversations?.find((c) => c.id === conversationId)?.model ?? null) : null;
  const initialModel = chooseModel(aiConfig.models, conversationModel, aiConfig.defaultModel);

  return (
    <div className="flex h-full min-h-[calc(100dvh-1px)] flex-col lg:flex-row">
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-3 border-b px-4 py-3 sm:px-6">
          <AgentAvatar agent={agent} />
          <div>
            <h1 className="font-semibold">{agent.codename}</h1>
            <p className="text-sm text-muted-foreground">{agent.title}</p>
          </div>
          {course && (
            <span className="ml-auto rounded-full border bg-accent px-3 py-1 text-xs text-accent-foreground" title="Course data shared with the agent">
              Context: {course.code}
            </span>
          )}
        </header>
        <ChatPanel
          key={conversationId ?? `new-${course?.id ?? ""}`}
          agentId={agent.id}
          conversationId={conversationId}
          courseId={course?.id ?? null}
          initialMessages={initial}
          models={models}
          initialModel={initialModel}
          canConfigureAi={can(membership.role, "institution.manage")}
          starters={skill?.starters ?? []}
        />
      </div>
      <aside className="border-t p-4 lg:w-72 lg:border-t-0 lg:border-l" aria-label="Conversation history">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-sm font-semibold">History</h2>
          <Link href={`/workspace/agents/${agent.id}`} className="text-xs text-primary hover:underline">
            New chat
          </Link>
        </div>
        <ConversationHistory
          agentId={agent.id}
          activeId={conversationId}
          initial={(conversations ?? []).map((c) => ({ id: c.id, title: c.title, courseCode: c.course?.code ?? null }))}
        />
      </aside>
    </div>
  );
}
