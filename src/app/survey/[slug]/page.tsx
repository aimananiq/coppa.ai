import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SURVEY_SCHEMAS } from "@/lib/survey/schemas";
import { SurveyRunner } from "./survey-runner";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const survey = SURVEY_SCHEMAS[slug];
  if (!survey) return { title: "Survey Not Found" };
  return { title: survey.title, description: survey.description };
}

export default async function SurveyPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const survey = SURVEY_SCHEMAS[slug];
  if (!survey) notFound();

  return (
    <main className="min-h-screen bg-[#f8f9fa] py-8 px-4">
      <div className="mx-auto max-w-3xl">
        <SurveyRunner slug={slug} schema={survey.schema} />
      </div>
    </main>
  );
}
