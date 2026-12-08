/** Versioned academic reference sources. A new guideline is added as another `KnowledgeSource`; agents need no change. */

export const KNOWLEDGE_CATEGORIES = [
  "quality-assurance",
  "cqi",
  "institutional",
  "departmental",
  "module-monitoring",
  "programme-monitoring",
  "programme-review",
  "review-criteria",
  "benchmarking",
  "terminology",
] as const;
export type KnowledgeCategory = (typeof KNOWLEDGE_CATEGORIES)[number];

export interface KnowledgeRecord {
  id: string;
  concept: string;
  category: KnowledgeCategory;
  /** Paraphrase of the source, never a quotation. */
  summary: string;
  section: string;
  /** Printed page numbers, [first, last]. */
  pages: readonly [number, number];
  /** Extra search cues, including Bahasa Melayu. */
  keywords: readonly string[];
  evidence?: readonly string[];
  limitation?: string;
}

export interface KnowledgeSource {
  id: string;
  shortName: string;
  title: string;
  publisher: string;
  published: string;
  /** SHA-256 of the PDF the records were written from. */
  sha256: string;
  pdfPages: number;
  /** PDF page = printed page + offset (main body). */
  pdfPageOffset: number;
  status: "historical_guidance";
  /** Shown with every retrieval so nothing is presented as a current requirement. */
  caveat: string;
  records: readonly KnowledgeRecord[];
}
