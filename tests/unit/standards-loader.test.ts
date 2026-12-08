import { describe, expect, it, beforeEach } from "vitest";
import {
  loadRulesets,
  getClausesForDocType,
  getAllClauses,
  getAiPolicyElements,
  _resetCache,
} from "@/lib/standards/loader";

describe("loadRulesets", () => {
  beforeEach(() => {
    _resetCache();
  });

  it("loads and validates all JSON rulesets from the rulesets directory", () => {
    const rulesets = loadRulesets();
    expect(rulesets.length).toBeGreaterThanOrEqual(1);
    for (const rs of rulesets) {
      expect(rs.id).toBeDefined();
      expect(rs.version).toMatch(/^\d+\.\d+\.\d+$/);
      expect(["draft_unverified", "verified", "retired"]).toContain(rs.status);
    }
  });

  it("caches rulesets on second call", () => {
    const first = loadRulesets();
    const second = loadRulesets();
    expect(first).toBe(second);
  });
});

describe("getAllClauses", () => {
  beforeEach(() => {
    _resetCache();
  });

  it("returns a flat array of all clauses across all rulesets", () => {
    const clauses = getAllClauses();
    expect(clauses.length).toBeGreaterThan(0);
    for (const c of clauses) {
      expect(c.clause).toBeDefined();
      expect(c.validator).toBeDefined();
    }
  });
});

describe("getClausesForDocType", () => {
  beforeEach(() => {
    _resetCache();
  });

  it("filters clauses to only those applicable to 'table4'", () => {
    const clauses = getClausesForDocType("table4");
    for (const c of clauses) {
      expect(c.docTypes).toContain("table4");
    }
  });

  it("returns different clause sets for different doc types", () => {
    const table4Clauses = getClausesForDocType("table4");
    const cqiClauses = getClausesForDocType("cqi");
    expect(table4Clauses.length).toBeGreaterThan(0);
    expect(cqiClauses.length).toBeGreaterThan(0);
  });
});

describe("getAiPolicyElements", () => {
  beforeEach(() => {
    _resetCache();
  });

  it("returns AI policy elements for maturity model scoring", () => {
    const elements = getAiPolicyElements();
    expect(elements.length).toBe(5);
    for (const el of elements) {
      expect(el.id).toBeDefined();
      expect(el.keywords.length).toBeGreaterThan(0);
    }
  });
});
