import "server-only";
import { redirect, notFound } from "next/navigation";
import type { Metadata } from "next";
import { requireMembership } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { UploadReview } from "@/components/upload/upload-review";

export const metadata: Metadata = { title: "Review — Upload Table 4" };

interface PageProps {
  searchParams: Promise<{ projectId?: string }>;
}

export default async function UploadReviewPage({ searchParams }: PageProps) {
  const { projectId } = await searchParams;
  if (!projectId) redirect("/workspace/upload");

  const membership = await requireMembership();
  const supabase = await createClient();

  const { data: project } = await supabase
    .from("academic_projects")
    .select("id, title, context")
    .eq("id", projectId)
    .eq("institution_id", membership.institutionId)
    .single();

  if (!project) notFound();

  // Adapt context to metadata shape expected by UploadReview
  const adapted = { id: project.id, title: project.title, metadata: project.context as unknown as Record<string, unknown> };

  return <UploadReview project={adapted} />;
}
