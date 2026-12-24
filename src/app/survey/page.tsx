import type { Metadata } from "next";
import Link from "next/link";
import { SURVEY_SCHEMAS } from "@/lib/survey/schemas";

export const metadata: Metadata = {
  title: "Research Surveys — Coursefile.AI",
  description: "Participate in the Coursefile.AI research evaluation. Your anonymous responses help improve AI-assisted academic quality assurance in Malaysian higher education.",
};

const SURVEY_META: Record<string, { icon: string; audience: string; time: string; items: number }> = {
  "academic-staff": { icon: "school", audience: "Course owners, subject experts, editors, lecturers", time: "12–15 min", items: 30 },
  reviewer: { icon: "rate_review", audience: "Independent reviewers, QA officers", time: "8–10 min", items: 15 },
  leadership: { icon: "leaderboard", audience: "Deans, programme coordinators, senior management", time: "5–7 min", items: 12 },
};

export default function SurveyIndexPage() {
  return (
    <main className="min-h-screen bg-[#f8f9fa]">
      {/* Header */}
      <div className="bg-white border-b border-gray-200">
        <div className="mx-auto max-w-3xl px-4 py-12 text-center">
          <div className="mb-4 inline-flex size-16 items-center justify-center rounded-full bg-[#1a1a2e] text-white">
            <svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 20h9" /><path d="M16.376 3.622a1 1 0 0 1 3.002 3.002L7.368 18.635a2 2 0 0 1-.855.506l-2.872.838a.5.5 0 0 1-.62-.62l.838-2.872a2 2 0 0 1 .506-.855z" />
            </svg>
          </div>
          <h1 className="text-3xl font-semibold text-gray-900 sm:text-4xl">
            Coursefile.AI Research Survey
          </h1>
          <p className="mt-3 text-lg text-gray-600 max-w-xl mx-auto">
            Help us evaluate AI-assisted academic coursefile preparation in Malaysian higher education. Your responses are anonymous.
          </p>
        </div>
      </div>

      {/* Survey cards */}
      <div className="mx-auto max-w-3xl px-4 py-10">
        <p className="mb-6 text-sm font-medium uppercase tracking-wider text-gray-500">
          Select your survey
        </p>
        <div className="grid gap-4">
          {Object.entries(SURVEY_SCHEMAS).map(([slug, schema]) => {
            const meta = SURVEY_META[slug];
            return (
              <Link
                key={slug}
                href={`/survey/${slug}`}
                className="group block rounded-2xl border border-gray-200 bg-white p-6 shadow-sm transition-all hover:shadow-md hover:-translate-y-0.5"
              >
                <div className="flex items-start gap-4">
                  <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-[#1a1a2e]/5 text-[#1a1a2e] group-hover:bg-[#1a1a2e]/10 transition-colors">
                    <span className="material-symbols-rounded text-[24px]">{meta?.icon ?? "quiz"}</span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <h2 className="text-lg font-semibold text-gray-900 group-hover:text-[#1a1a2e] transition-colors">
                      {schema.title}
                    </h2>
                    <p className="mt-1 text-sm text-gray-600 line-clamp-2">
                      {schema.description}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-3 text-xs text-gray-500">
                      {meta && (
                        <>
                          <span className="inline-flex items-center gap-1">
                            <span className="material-symbols-rounded text-[16px]">group</span>
                            {meta.audience}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <span className="material-symbols-rounded text-[16px]">schedule</span>
                            {meta.time}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <span className="material-symbols-rounded text-[16px]">format_list_numbered</span>
                            {meta.items} items
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="shrink-0 text-gray-400 group-hover:text-[#1a1a2e] transition-colors">
                    <span className="material-symbols-rounded text-[24px]">arrow_forward</span>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>

        {/* Footer note */}
        <div className="mt-10 rounded-xl bg-white border border-gray-200 p-5 text-center">
          <p className="text-sm text-gray-600">
            This research is conducted by Innovative University College (IUC), Malaysia.
            All responses are anonymous and stored securely. No personally identifiable information is collected.
          </p>
          <p className="mt-2 text-xs text-gray-400">
            Powered by coursefile.ai
          </p>
        </div>
      </div>
    </main>
  );
}
