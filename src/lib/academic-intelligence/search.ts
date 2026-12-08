import { MR_CIIQ_2014 } from "./sources/mr-ciiq-2014";
import type { KnowledgeCategory, KnowledgeRecord, KnowledgeSource } from "./types";

export const KNOWLEDGE_SOURCES: readonly KnowledgeSource[] = [MR_CIIQ_2014];

const STOPWORDS = new Set(
  "a an and are as at be by can do does for from how in is it of on or our should that the their this to we what when which who with you your apa apakah bagaimana dan dengan di ini itu ke kalau mana nak saya untuk yang".split(" "),
);

const tokens = (text: string) =>
  (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((t) => t.length > 1 && !STOPWORDS.has(t)).map((t) => (t.length > 4 && t.endsWith("s") ? t.slice(0, -1) : t));

export interface KnowledgeHit {
  source: KnowledgeSource;
  record: KnowledgeRecord;
  score: number;
}

/**
 * Deterministic keyword retrieval over the curated records (concept and keyword matches weigh more than body text;
 * rarer words weigh more). Records matching nothing are never returned, so an unrelated query yields no citation.
 */
export function searchKnowledge(query: string, options: { category?: KnowledgeCategory; limit?: number } = {}): KnowledgeHit[] {
  const wanted = [...new Set(tokens(query))];
  const all = KNOWLEDGE_SOURCES.flatMap((source) =>
    source.records.map((record) => ({
      source,
      record,
      head: new Set(tokens(`${record.concept} ${record.keywords.join(" ")}`)),
      body: new Set(tokens(`${record.summary} ${record.evidence?.join(" ") ?? ""} ${record.section}`)),
    })),
  );
  const weight = new Map(wanted.map((t) => [t, Math.log(1 + all.length / (1 + all.filter((d) => d.head.has(t) || d.body.has(t)).length))]));
  return all
    .filter((d) => !options.category || d.record.category === options.category)
    .map((d) => ({ source: d.source, record: d.record, score: wanted.reduce((sum, t) => sum + (weight.get(t) ?? 0) * (d.head.has(t) ? 3 : d.body.has(t) ? 1 : 0), 0) }))
    .filter((h) => (wanted.length === 0 ? Boolean(options.category) : h.score > 0))
    .sort((a, b) => b.score - a.score || a.record.id.localeCompare(b.record.id))
    .slice(0, options.limit ?? 6);
}

export function citation(source: KnowledgeSource, record: KnowledgeRecord): string {
  const [first, last] = record.pages;
  const range = (a: number, b: number) => (a === b ? `${a}` : `${a}–${b}`);
  return `[${source.shortName}, §${record.section}, p. ${range(first, last)} (PDF ${range(first + source.pdfPageOffset, last + source.pdfPageOffset)})]`;
}

/** Text returned to a model. */
export function formatHits(hits: readonly KnowledgeHit[]): string {
  if (hits.length === 0) {
    return "No matching passage in the built-in academic guidance. Do not cite it for this point; use institution documents or mark [TO VERIFY].";
  }
  const caveats = [...new Set(hits.map((h) => h.source.caveat))];
  const body = hits.map(({ source, record }) =>
    [
      `${citation(source, record)} ${record.concept}`,
      record.summary,
      record.evidence ? `Evidence/data: ${record.evidence.join("; ")}.` : null,
      record.limitation ? `Limitation: ${record.limitation}` : null,
    ]
      .filter(Boolean)
      .join("\n"),
  );
  return `STATUS: ${caveats.join(" ")}\nThe entries below are Coursefile.ai paraphrases, not quotations. Copy citations exactly.\n\n${body.join("\n\n")}`;
}
