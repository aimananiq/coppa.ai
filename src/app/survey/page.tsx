import type { Metadata } from "next";
import Link from "next/link";
import { SURVEY_SCHEMAS } from "@/lib/survey/schemas";

export const metadata: Metadata = {
  title: "Research Survey — Coursefile.AI",
  description: "Participate in the Coursefile.AI research evaluation. Your anonymous responses help improve AI-assisted academic quality assurance in Malaysian higher education.",
};

const SURVEY_META: Record<string, { icon: string; audience: string; time: string; items: number }> = {
  "academic-staff": { icon: "school", audience: "Course owners, subject experts, editors, lecturers, programme coordinators", time: "~10 min", items: 19 },
  "expert-review": { icon: "rate_review", audience: "Subject-matter experts (content validity review)", time: "~10 min", items: 19 },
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

        {/* Citations */}
        <div className="mt-10 rounded-xl bg-white border border-gray-200 p-5">
          <p className="text-xs font-medium uppercase tracking-wider text-gray-500 mb-3">Item sources</p>
          <ul className="space-y-2 text-xs text-gray-600 leading-relaxed">
            <li>
              <strong>PE1–3, EE1–4, BI1–3:</strong> Weis, L., Lapuh Bele, J., &amp; Erčulj, V. (2026). Acceptance and use of generative artificial intelligence in higher education: A UTAUT-based model integrating trust and privacy. <em>Education Sciences, 16</em>, 173.{" "}
              <a href="https://doi.org/10.3390/educsci16020173" target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline">doi:10.3390/educsci16020173</a>
            </li>
            <li>
              <strong>SI1–3:</strong> Cabero-Almenara, J., Palacios-Rodríguez, A., Loaiza-Aguirre, M. I., &amp; Andrade-Abarca, P. S. (2024). The impact of pedagogical beliefs on the adoption of generative AI in higher education: Predictive model from UTAUT2. <em>Frontiers in Artificial Intelligence, 7</em>, 1497705.{" "}
              <a href="https://doi.org/10.3389/frai.2024.1497705" target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline">doi:10.3389/frai.2024.1497705</a>
            </li>
            <li>
              <strong>IQ1–3:</strong> Cheng, Y., &amp; Liu, H. (2026). When crisis awareness weakens rational evaluation: The conditional role of information quality in college English teachers&apos; adoption of generative AI. <em>Frontiers in Psychology, 17</em>, 1822948.{" "}
              <a href="https://doi.org/10.3389/fpsyg.2026.1822948" target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline">doi:10.3389/fpsyg.2026.1822948</a>
            </li>
            <li>
              <strong>CA1–3:</strong> Self-drafted exploratory items (reported separately).
            </li>
          </ul>
        </div>

        {/* Footer note */}
        <div className="mt-4 rounded-xl bg-white border border-gray-200 p-5 text-center">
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
