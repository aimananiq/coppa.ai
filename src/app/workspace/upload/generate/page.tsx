import "server-only";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { requireMembership } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { UploadGenerate } from "@/components/upload/upload-generate";

export const metadata: Metadata = { title: "Generating — Upload Table 4" };

interface PageProps {
  searchParams: Promise<{ generationId?: string }>;
}

type Generation = {
  id: string;
  course_code: string | null;
  course_name: string | null;
  status: string | null;
  avg_quality_score: number | null;
};

export default async function UploadGeneratePage({ searchParams }: PageProps) {
  const { generationId } = await searchParams;
  if (!generationId) redirect("/workspace/upload");

  const membership = await requireMembership();
  const supabase = await createClient();

  // Table not yet in generated types — use `as never` casts per project pattern.
  const { data: generation } = await (
    supabase
      .from("generation_events" as never)
      .select("id, course_code, course_name, status, avg_quality_score")
      .eq("id" as never, generationId)
      .eq("institution_id" as never, membership.institutionId)
      .single() as unknown as Promise<{ data: Generation | null; error: unknown }>
  );

  if (!generation) redirect("/workspace/upload");

  return <UploadGenerate generationId={generationId} initialGeneration={generation} />;
}
