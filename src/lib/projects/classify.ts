import type { Extracted } from "./extract";

export const DOCUMENT_CATEGORIES = [
  "table4", "programme_structure", "programme_outcomes", "course_outcomes", "programme_standards", "academic_policy",
  "course_outline", "lesson_plan", "teaching_notes", "textbook", "assessment_plan", "assessment_rubric", "jsu",
  "clo_plo_analysis", "teaching_activities", "cqi_report", "student_data", "academic_reference", "academic_template", "other",
] as const;
export type DocumentCategory = (typeof DOCUMENT_CATEGORIES)[number];

export const CATEGORY_LABELS: Record<DocumentCategory, string> = {
  table4: "Table 4", programme_structure: "Programme Structure", programme_outcomes: "Programme Learning Outcomes",
  course_outcomes: "Course Learning Outcomes", programme_standards: "Programme Standards", academic_policy: "Academic Policy",
  course_outline: "Course Outline", lesson_plan: "Lesson Plan", teaching_notes: "Teaching Notes", textbook: "Textbook",
  assessment_plan: "Assessment Plan", assessment_rubric: "Assessment Rubric", jsu: "JSU", clo_plo_analysis: "CLO-PLO Analysis",
  teaching_activities: "Teaching Activities", cqi_report: "CQI Report", student_data: "Student Achievement Data",
  academic_reference: "Academic Reference", academic_template: "Academic Template", other: "Other Supporting Document",
};

const KEYWORDS: Record<Exclude<DocumentCategory, "other">, string[]> = {
  table4: ["table 4", "table4", "jadual 4", "course information", "maklumat kursus", "student learning time", "masa pembelajaran pelajar", "synopsis", "sinopsis"],
  programme_structure: ["programme structure", "struktur program", "course structure", "credit distribution"],
  programme_outcomes: ["programme learning outcome", "program learning outcome", "hasil pembelajaran program", "plo1", "plo 1", "programme educational objective"],
  course_outcomes: ["course learning outcome", "hasil pembelajaran kursus", "clo1", "clo 1"],
  programme_standards: ["programme standard", "standard program", "code of practice", "coppa", "mqa", "malaysian qualifications"],
  academic_policy: ["academic policy", "academic regulation", "academic guideline", "dasar akademik", "garis panduan akademik", "peraturan akademik"],
  course_outline: ["course outline", "outline kursus", "course syllabus", "sylabus", "silibus"],
  lesson_plan: ["lesson plan", "rancangan pengajaran", "weekly plan", "teaching plan"],
  teaching_notes: ["teaching notes", "nota pengajaran", "lecturer guide", "instructor guide"],
  textbook: ["chapter 1", "bab 1", "textbook", "buku teks", "learning objectives of this chapter"],
  assessment_plan: ["assessment plan", "pelan penilaian", "course assessment", "assessment method", "coursework"],
  assessment_rubric: ["rubric", "rubrik", "marking criteria", "marking scheme", "skema pemarkahan"],
  jsu: ["jsu", "jadual spesifikasi ujian", "table of specification", "test specification"],
  clo_plo_analysis: ["clo-plo", "clo plo", "clo/plo", "mapping matrix", "matriks pemetaan", "alignment matrix"],
  teaching_activities: ["teaching activit", "learning activit", "aktiviti pengajaran", "tutorial activit"],
  cqi_report: ["cqi", "continuous quality improvement", "penambahbaikan berterusan", "corrective action"],
  student_data: ["student result", "markah pelajar", "attainment", "grade distribution", "student achievement", "keputusan pelajar"],
  academic_reference: ["references", "bibliography", "rujukan", "journal of", "isbn"],
  academic_template: ["template", "templat", "borang", "form no", "format"],
};

/** A bounded sample of the document text used for classification and previews. */
export function sampleText(e: Extracted, max = 8000): string {
  if (e.kind === "text") return e.text.slice(0, max);
  if (e.kind === "pdf") return e.pages.slice(0, 4).map((p) => p.text).join("\n").slice(0, max);
  if (e.kind === "docx") {
    const parts: string[] = [];
    for (const b of e.blocks) {
      parts.push(b.t === "table" ? b.rows.slice(0, 6).map((r) => r.join(" ")).join("\n") : b.text);
      if (parts.join("\n").length > max) break;
    }
    return parts.join("\n").slice(0, max);
  }
  return e.sheets
    .slice(0, 8)
    .map((s) => `${s.name}\n${s.rows.slice(0, 25).map((r) => r.join(" ")).join("\n")}`)
    .join("\n")
    .slice(0, max);
}

/** Deterministic, explainable classification: filename hits weigh more than content hits. */
export function classifyDocument(fileName: string, extracted: Extracted): { category: DocumentCategory; confidence: number } {
  const name = fileName.toLowerCase().replace(/[_-]+/g, " ");
  const text = sampleText(extracted).toLowerCase();
  let best: { category: DocumentCategory; score: number } = { category: "other", score: 0 };
  for (const [category, words] of Object.entries(KEYWORDS) as Array<[Exclude<DocumentCategory, "other">, string[]]>) {
    let score = 0;
    for (const w of words) {
      if (name.includes(w)) score += 5;
      const hits = text.split(w).length - 1;
      score += Math.min(hits, 3);
    }
    if (score > best.score) best = { category, score };
  }
  if (best.score < 3) return { category: "other", confidence: 20 };
  return { category: best.category, confidence: Math.min(95, 35 + best.score * 7) };
}
