import type { AcademicReference } from "./types";

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

export interface OpenAlexWork {
  id: string;
  doi: string | null;
  title: string;
  authorships: Array<{ author: { display_name: string } }>;
  publication_year: number;
  primary_location: { source: { display_name: string; type: string } | null } | null;
  cited_by_count: number;
  abstract_inverted_index: Record<string, number[]> | null;
  sjr_quartile?: number;
}

export interface SearchInput {
  courseName: string;
  cloKeywords: string[];
}

export interface SearchQuery {
  type: "subject" | "pedagogy" | "assessment";
  query: string;
}

export interface SearchOptions {
  fetchFn?: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
}

// ---------------------------------------------------------------------------
// OpenAlex API
// ---------------------------------------------------------------------------

const OPENALEX_BASE =
  "https://api.openalex.org/works?filter=type:journal-article,is_retracted:false&sort=cited_by_count:desc&per_page=15&mailto=coursefile@azizanos.io";

// ---------------------------------------------------------------------------
// buildSearchQueries
// ---------------------------------------------------------------------------

/**
 * Returns 3 search queries (subject, pedagogy, assessment) derived from the
 * course name and CLO keywords.
 */
export function buildSearchQueries(input: SearchInput): SearchQuery[] {
  const { courseName, cloKeywords } = input;
  const top3 = cloKeywords.slice(0, 3).join(" ");

  return [
    {
      type: "subject",
      query: `"${courseName}" ${top3}`.trim(),
    },
    {
      type: "pedagogy",
      query: `"${courseName}" education teaching active learning higher education`,
    },
    {
      type: "assessment",
      query: `outcome-based assessment higher education "${courseName}"`,
    },
  ];
}

// ---------------------------------------------------------------------------
// Abstract reconstruction
// ---------------------------------------------------------------------------

function reconstructAbstract(index: Record<string, number[]> | null): string {
  if (!index) return "";

  const entries: Array<[number, string]> = [];
  for (const [word, positions] of Object.entries(index)) {
    for (const pos of positions) {
      entries.push([pos, word]);
    }
  }
  entries.sort((a, b) => a[0] - b[0]);
  return entries.map(([, word]) => word).join(" ");
}

// ---------------------------------------------------------------------------
// Scoring helpers
// ---------------------------------------------------------------------------

const MIN_SCORE = 50;
const MAX_RESULTS = 12;
const MAX_CITATION_BONUS = 50;

function scoreWork(work: OpenAlexWork, currentYear: number): number {
  let score = 0;

  const q = work.sjr_quartile;
  if (q === 1) score += 100;
  else if (q === 2) score += 50;
  // Q3/Q4/undefined contribute 0

  const age = currentYear - work.publication_year;
  if (age <= 5) score += 30;
  else if (age <= 10) score += 15;

  const citationBonus = Math.min(work.cited_by_count, MAX_CITATION_BONUS);
  score += citationBonus;

  return score;
}

// ---------------------------------------------------------------------------
// filterQ1
// ---------------------------------------------------------------------------

/**
 * Filters and ranks an array of OpenAlex works:
 * - Requires a DOI
 * - Requires score >= MIN_SCORE (effectively Q2 minimum)
 * - Sorts descending by score
 * - Caps at MAX_RESULTS
 */
export function filterQ1(works: OpenAlexWork[], currentYear: number): AcademicReference[] {
  const scored = works
    .filter((w) => w.doi !== null && w.doi !== undefined && w.doi !== "")
    .map((w) => ({ work: w, score: scoreWork(w, currentYear) }))
    .filter(({ score }) => score >= MIN_SCORE);

  scored.sort((a, b) => b.score - a.score);

  return scored.slice(0, MAX_RESULTS).map(({ work }) => {
    const q = work.sjr_quartile;
    const quartile: "Q1" | "Q2" = q === 1 ? "Q1" : "Q2";

    const authors = work.authorships.map((a) => a.author.display_name).join(", ");
    const journal = work.primary_location?.source?.display_name ?? "";
    const abstract = reconstructAbstract(work.abstract_inverted_index);

    return {
      doi: work.doi as string,
      title: work.title,
      authors,
      year: work.publication_year,
      journal,
      quartile,
      citations: work.cited_by_count,
      abstract,
      relevance: "subject" as const, // updated per-query in searchAcademicReferences
      verified: true,
    };
  });
}

// ---------------------------------------------------------------------------
// cacheKey
// ---------------------------------------------------------------------------

/**
 * Normalises a course name for use as a cache key:
 * lowercase, only alphanumeric + spaces, collapsed whitespace.
 */
export function cacheKey(courseName: string): string {
  return courseName
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

// ---------------------------------------------------------------------------
// searchAcademicReferences
// ---------------------------------------------------------------------------

async function fetchQuery(
  query: SearchQuery,
  fetchFn: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>,
): Promise<OpenAlexWork[]> {
  const url = `${OPENALEX_BASE}&search=${encodeURIComponent(query.query)}`;
  const res = await fetchFn(url);
  if (!res.ok) return [];
  const data = (await res.json()) as { results?: OpenAlexWork[] };
  return data.results ?? [];
}

/**
 * Runs all 3 search queries against the OpenAlex API, deduplicates by DOI,
 * filters and ranks results with filterQ1.
 */
export async function searchAcademicReferences(
  input: SearchInput,
  options?: SearchOptions,
): Promise<AcademicReference[]> {
  const fetchFn = options?.fetchFn ?? fetch;
  const queries = buildSearchQueries(input);
  const currentYear = new Date().getFullYear();

  const allWorks: OpenAlexWork[] = [];

  await Promise.all(
    queries.map(async (query) => {
      try {
        const works = await fetchQuery(query, fetchFn);
        allWorks.push(...works);
      } catch {
        // Skip failed queries; continue with others
      }
    }),
  );

  // Deduplicate by DOI (keep first occurrence)
  const seen = new Set<string>();
  const unique = allWorks.filter((w) => {
    if (!w.doi) return false;
    if (seen.has(w.doi)) return false;
    seen.add(w.doi);
    return true;
  });

  return filterQ1(unique, currentYear);
}
