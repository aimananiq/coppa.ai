import { describe, expect, it } from "vitest";
import {
  buildSearchQueries,
  filterQ1,
  searchAcademicReferences,
  cacheKey,
  type OpenAlexWork,
} from "@/lib/coursefile/references";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeWork(overrides: Partial<OpenAlexWork> = {}): OpenAlexWork {
  return {
    id: "W" + Math.random().toString(36).slice(2),
    doi: "https://doi.org/10.1234/" + Math.random().toString(36).slice(2),
    title: "Sample Academic Paper",
    authorships: [{ author: { display_name: "Smith, J." } }],
    publication_year: 2022,
    primary_location: {
      source: { display_name: "Journal of Education", type: "journal" },
    },
    cited_by_count: 10,
    abstract_inverted_index: { Introduction: [0], to: [1], education: [2] },
    sjr_quartile: 1,
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// buildSearchQueries
// ---------------------------------------------------------------------------

describe("buildSearchQueries", () => {
  it("builds 3 queries from course context", () => {
    const queries = buildSearchQueries({
      courseName: "Financial Accounting",
      cloKeywords: ["ledger", "balance sheet", "reporting"],
    });

    expect(queries).toHaveLength(3);
    const types = queries.map((q) => q.type);
    expect(types).toContain("subject");
    expect(types).toContain("pedagogy");
    expect(types).toContain("assessment");
  });

  it("subject query contains the course name", () => {
    const queries = buildSearchQueries({
      courseName: "Islamic Tourism",
      cloKeywords: ["halal", "hospitality", "culture"],
    });
    const subject = queries.find((q) => q.type === "subject");
    expect(subject?.query).toContain("Islamic Tourism");
  });

  it("subject query includes first 3 keywords", () => {
    const queries = buildSearchQueries({
      courseName: "Data Structures",
      cloKeywords: ["algorithms", "sorting", "trees", "graphs", "hashing"],
    });
    const subject = queries.find((q) => q.type === "subject");
    expect(subject?.query).toContain("algorithms");
    expect(subject?.query).toContain("sorting");
    expect(subject?.query).toContain("trees");
    expect(subject?.query).not.toContain("graphs");
  });

  it("pedagogy query contains education teaching terms", () => {
    const queries = buildSearchQueries({
      courseName: "Thermodynamics",
      cloKeywords: ["heat", "entropy"],
    });
    const pedagogy = queries.find((q) => q.type === "pedagogy");
    expect(pedagogy?.query).toContain("education");
    expect(pedagogy?.query).toContain("teaching");
    expect(pedagogy?.query).toContain("Thermodynamics");
  });

  it("assessment query contains outcome-based assessment terms", () => {
    const queries = buildSearchQueries({
      courseName: "Calculus",
      cloKeywords: ["differentiation"],
    });
    const assessment = queries.find((q) => q.type === "assessment");
    expect(assessment?.query).toContain("outcome-based assessment");
    expect(assessment?.query).toContain("Calculus");
  });
});

// ---------------------------------------------------------------------------
// filterQ1
// ---------------------------------------------------------------------------

describe("filterQ1", () => {
  it("prioritises Q1 journals with 10+ citations within 5 years", () => {
    const currentYear = 2025;
    const works: OpenAlexWork[] = [
      makeWork({ sjr_quartile: 2, cited_by_count: 20, publication_year: 2023 }), // Q2 recent
      makeWork({ sjr_quartile: 1, cited_by_count: 50, publication_year: 2021 }), // Q1 high-citation recent
      makeWork({ sjr_quartile: 1, cited_by_count: 5, publication_year: 2015 }), // Q1 old few citations
    ];

    const results = filterQ1(works, currentYear);
    // Q1 high-citation recent should be first
    expect(results[0]?.quartile).toBe("Q1");
    expect(results[0]?.citations).toBe(50);
  });

  it("includes Q2 as fallback when Q1 results are sparse", () => {
    const currentYear = 2025;
    const works: OpenAlexWork[] = [
      makeWork({ sjr_quartile: 2, cited_by_count: 30, publication_year: 2022 }),
      makeWork({ sjr_quartile: 2, cited_by_count: 20, publication_year: 2021 }),
    ];

    const results = filterQ1(works, currentYear);
    expect(results.length).toBeGreaterThan(0);
    expect(results.every((r) => r.quartile === "Q2")).toBe(true);
  });

  it("caps at 12 results", () => {
    const currentYear = 2025;
    const works: OpenAlexWork[] = Array.from({ length: 20 }, (_, i) =>
      makeWork({
        doi: `https://doi.org/10.1234/work${i}`,
        sjr_quartile: 1,
        cited_by_count: 100,
        publication_year: 2022,
      }),
    );

    const results = filterQ1(works, currentYear);
    expect(results.length).toBeLessThanOrEqual(12);
  });

  it("excludes works without DOIs", () => {
    const currentYear = 2025;
    const works: OpenAlexWork[] = [
      makeWork({ doi: null }),
      makeWork({ doi: "https://doi.org/10.9999/valid" }),
    ];

    const results = filterQ1(works, currentYear);
    expect(results.every((r) => r.doi !== null)).toBe(true);
  });

  it("filters out low-scoring works (below 50 threshold)", () => {
    const currentYear = 2025;
    // Q2 (+50) with old age (no bonus) and 0 citations (+0) = score 50 exactly — passes
    // No quartile (0) with 0 citations = score 0 — filtered
    const works: OpenAlexWork[] = [
      makeWork({ sjr_quartile: undefined, cited_by_count: 0, publication_year: 2000 }),
    ];

    const results = filterQ1(works, currentYear);
    expect(results).toHaveLength(0);
  });

  it("reconstructs abstract from inverted index", () => {
    const currentYear = 2025;
    const works: OpenAlexWork[] = [
      makeWork({
        sjr_quartile: 1,
        cited_by_count: 50,
        abstract_inverted_index: {
          Hello: [0],
          world: [1],
          of: [2],
          education: [3],
        },
      }),
    ];

    const results = filterQ1(works, currentYear);
    expect(results[0]?.abstract).toBe("Hello world of education");
  });
});

// ---------------------------------------------------------------------------
// searchAcademicReferences
// ---------------------------------------------------------------------------

describe("searchAcademicReferences", () => {
  it("returns references with DOIs and verified flag", async () => {
    const fakeWork: OpenAlexWork = makeWork({
      doi: "https://doi.org/10.1234/fake001",
      sjr_quartile: 1,
      cited_by_count: 80,
      publication_year: 2022,
      title: "Active Learning in Higher Education",
      authorships: [{ author: { display_name: "Jones, A." } }],
      primary_location: {
        source: { display_name: "Journal of Higher Education", type: "journal" },
      },
      abstract_inverted_index: { Active: [0], learning: [1], matters: [2] },
    });

    const fakeResponse = {
      results: [fakeWork],
    };

    const fetchFn = async (_url: RequestInfo | URL): Promise<Response> =>
      ({
        ok: true,
        json: async () => fakeResponse,
      }) as Response;

    const refs = await searchAcademicReferences(
      { courseName: "Higher Education", cloKeywords: ["learning", "assessment"] },
      { fetchFn },
    );

    expect(refs.length).toBeGreaterThan(0);
    expect(refs[0]?.doi).toBe("https://doi.org/10.1234/fake001");
    expect(refs[0]?.verified).toBe(true);
  });

  it("deduplicates results by DOI across multiple queries", async () => {
    const fakeWork: OpenAlexWork = makeWork({
      doi: "https://doi.org/10.1234/dup001",
      sjr_quartile: 1,
      cited_by_count: 60,
      publication_year: 2021,
    });

    let callCount = 0;
    const fetchFn = async (_url: RequestInfo | URL): Promise<Response> => {
      callCount++;
      return {
        ok: true,
        json: async () => ({ results: [fakeWork] }),
      } as Response;
    };

    const refs = await searchAcademicReferences(
      { courseName: "Education", cloKeywords: ["teaching", "learning"] },
      { fetchFn },
    );

    // 3 queries called but DOI deduped → only 1 unique ref
    expect(callCount).toBe(3);
    const dois = refs.map((r) => r.doi);
    const uniqueDois = new Set(dois);
    expect(uniqueDois.size).toBe(dois.length);
  });

  it("handles fetch errors gracefully and continues with other queries", async () => {
    let callCount = 0;
    const goodWork: OpenAlexWork = makeWork({
      doi: "https://doi.org/10.9999/good001",
      sjr_quartile: 1,
      cited_by_count: 70,
      publication_year: 2023,
    });

    const fetchFn = async (_url: RequestInfo | URL): Promise<Response> => {
      callCount++;
      if (callCount === 1) throw new Error("Network error");
      return {
        ok: true,
        json: async () => ({ results: [goodWork] }),
      } as Response;
    };

    const refs = await searchAcademicReferences(
      { courseName: "Biology", cloKeywords: ["cells", "genetics"] },
      { fetchFn },
    );

    // Should not throw; should return results from successful queries
    expect(callCount).toBe(3);
    expect(refs.length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// cacheKey
// ---------------------------------------------------------------------------

describe("cacheKey", () => {
  it("normalises course names to lowercase", () => {
    expect(cacheKey("Financial Accounting")).toBe("financial accounting");
  });

  it("removes non-alphanumeric characters except spaces", () => {
    expect(cacheKey("Islamic Tourism!")).toBe("islamic tourism");
  });

  it("collapses multiple whitespace to single space", () => {
    expect(cacheKey("Data   Structures")).toBe("data structures");
  });

  it("handles mixed punctuation and case", () => {
    expect(cacheKey("C++ Programming (Advanced)")).toBe("c programming advanced");
  });
});
