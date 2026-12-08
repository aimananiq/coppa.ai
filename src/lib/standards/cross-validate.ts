import type { DocType, HybridCheckResult } from "@/lib/coursefile/types";

// ---------------------------------------------------------------------------
// Helpers — extract structured data from flattened document key maps
// ---------------------------------------------------------------------------

/** Extract assessment name→weight pairs from flattened keys like assessment_0_name / assessment_0_weight */
function extractWeights(doc: Record<string, unknown>): Map<string, string> {
  const weights = new Map<string, string>();
  const indices = new Set<string>();

  for (const key of Object.keys(doc)) {
    const m = key.match(/^assessment_(\d+)_name$/);
    if (m) indices.add(m[1]!);
  }

  for (const idx of indices) {
    const name = doc[`assessment_${idx}_name`];
    const weight = doc[`assessment_${idx}_weight`];
    if (typeof name === "string" && typeof weight === "string") {
      weights.set(name.trim().toLowerCase(), weight.trim());
    }
  }

  return weights;
}

/** Extract CLO IDs from flattened keys like clos_0_id */
function extractCloIds(doc: Record<string, unknown>): Set<string> {
  const ids = new Set<string>();
  for (const [key, value] of Object.entries(doc)) {
    if (/^clos_\d+_id$/.test(key) && typeof value === "string") {
      ids.add(value.trim());
    }
  }
  return ids;
}

/** Extract SLT total from slt_total key */
function extractSlt(doc: Record<string, unknown>): string | null {
  const v = doc["slt_total"];
  return typeof v === "string" ? v.trim() : null;
}

/** Extract week→topic pairs from weekly_plan_N_week / weekly_plan_N_topic */
function extractWeeklyTopics(
  doc: Record<string, unknown>,
  prefix: "weekly_plan" | "weekly_activities",
): Map<string, string> {
  const topics = new Map<string, string>();
  const indices = new Set<string>();

  for (const key of Object.keys(doc)) {
    const m = key.match(new RegExp(`^${prefix}_(\\d+)_week$`));
    if (m) indices.add(m[1]!);
  }

  for (const idx of indices) {
    const week = doc[`${prefix}_${idx}_week`];
    const topic = doc[`${prefix}_${idx}_topic`];
    if (typeof week === "string" && typeof topic === "string") {
      topics.set(week.trim(), topic.trim().toLowerCase());
    }
  }

  return topics;
}

// ---------------------------------------------------------------------------
// Checks
// ---------------------------------------------------------------------------

function checkAssessmentWeightsMatch(
  docs: Map<DocType, Record<string, unknown>>,
): HybridCheckResult {
  const sources: Array<{ name: DocType; weights: Map<string, string> }> = [];

  for (const dt of ["cap", "lesson_plan", "jsu"] as DocType[]) {
    const doc = docs.get(dt);
    if (doc) sources.push({ name: dt, weights: extractWeights(doc) });
  }

  if (sources.length < 2) {
    return {
      check: "assessment_weights_match",
      passed: true,
      score: 1,
      clause: null,
      reason: "Fewer than two documents with assessment data present — skipped.",
      category: "cross_doc",
    };
  }

  const mismatches: string[] = [];
  const reference = sources[0]!;

  for (const source of sources.slice(1)) {
    for (const [name, weight] of reference.weights) {
      const other = source.weights.get(name);
      if (other === undefined) {
        mismatches.push(
          `Assessment "${name}" in ${reference.name} not found in ${source.name}`,
        );
      } else if (other !== weight) {
        mismatches.push(
          `Assessment "${name}" weight ${weight} in ${reference.name} differs from ${other} in ${source.name}`,
        );
      }
    }
    // Check reverse: items in source not in reference
    for (const name of source.weights.keys()) {
      if (!reference.weights.has(name)) {
        mismatches.push(
          `Assessment "${name}" in ${source.name} not found in ${reference.name}`,
        );
      }
    }
  }

  const passed = mismatches.length === 0;
  return {
    check: "assessment_weights_match",
    passed,
    score: passed ? 1 : 0,
    clause: null,
    reason: passed
      ? "Assessment names and weights are consistent across CAP, lesson plan, and JSU."
      : `Assessment weight mismatches found: ${mismatches.join("; ")}`,
    category: "cross_doc",
  };
}

function checkCloDefinitionsMatch(
  docs: Map<DocType, Record<string, unknown>>,
): HybridCheckResult {
  const table4 = docs.get("table4");
  if (!table4) {
    return {
      check: "clo_definitions_match",
      passed: true,
      score: 1,
      clause: null,
      reason: "Table 4 not present — skipped.",
      category: "cross_doc",
    };
  }

  const masterIds = extractCloIds(table4);
  if (masterIds.size === 0) {
    return {
      check: "clo_definitions_match",
      passed: true,
      score: 1,
      clause: null,
      reason: "No CLO IDs found in Table 4 — skipped.",
      category: "cross_doc",
    };
  }

  const mismatches: string[] = [];

  for (const [dt, doc] of docs) {
    if (dt === "table4") continue;
    const ids = extractCloIds(doc);
    if (ids.size === 0) continue;

    for (const id of ids) {
      if (!masterIds.has(id)) {
        mismatches.push(`CLO "${id}" in ${dt} not defined in Table 4`);
      }
    }
  }

  const passed = mismatches.length === 0;
  return {
    check: "clo_definitions_match",
    passed,
    score: passed ? 1 : 0,
    clause: null,
    reason: passed
      ? `CLO IDs are consistent across all documents (${[...masterIds].join(", ")}).`
      : `CLO definition mismatches: ${mismatches.join("; ")}`,
    category: "cross_doc",
  };
}

function checkSltConsistent(
  docs: Map<DocType, Record<string, unknown>>,
): HybridCheckResult {
  const table4 = docs.get("table4");
  const lessonPlan = docs.get("lesson_plan");

  if (!table4 || !lessonPlan) {
    return {
      check: "slt_consistent",
      passed: true,
      score: 1,
      clause: null,
      reason: "Table 4 or lesson plan not present — skipped.",
      category: "cross_doc",
    };
  }

  const t4Slt = extractSlt(table4);
  const lpSlt = extractSlt(lessonPlan);

  if (t4Slt === null || lpSlt === null) {
    return {
      check: "slt_consistent",
      passed: true,
      score: 1,
      clause: null,
      reason: "SLT total not present in one or both documents — skipped.",
      category: "cross_doc",
    };
  }

  const passed = t4Slt === lpSlt;
  return {
    check: "slt_consistent",
    passed,
    score: passed ? 1 : 0,
    clause: null,
    reason: passed
      ? `SLT total (${t4Slt} hours) is consistent between Table 4 and lesson plan.`
      : `SLT total differs: Table 4 has ${t4Slt} hours, lesson plan has ${lpSlt} hours.`,
    category: "cross_doc",
  };
}

function checkWeeklyTopicsMatch(
  docs: Map<DocType, Record<string, unknown>>,
): HybridCheckResult {
  const lessonPlan = docs.get("lesson_plan");
  const teachingActivities = docs.get("teaching_activities");

  if (!lessonPlan || !teachingActivities) {
    return {
      check: "weekly_topics_match",
      passed: true,
      score: 1,
      clause: null,
      reason: "Lesson plan or teaching activities not present — skipped.",
      category: "cross_doc",
    };
  }

  const lpTopics = extractWeeklyTopics(lessonPlan, "weekly_plan");
  const taTopics = extractWeeklyTopics(teachingActivities, "weekly_activities");

  if (lpTopics.size === 0 || taTopics.size === 0) {
    return {
      check: "weekly_topics_match",
      passed: true,
      score: 1,
      clause: null,
      reason: "Weekly topic data not present in one or both documents — skipped.",
      category: "cross_doc",
    };
  }

  const mismatches: string[] = [];

  for (const [week, topic] of lpTopics) {
    const taTopic = taTopics.get(week);
    if (taTopic === undefined) {
      mismatches.push(`Week ${week} in lesson plan has no matching entry in teaching activities`);
    } else if (taTopic !== topic) {
      mismatches.push(
        `Week ${week} topic mismatch: lesson plan has "${topic}", teaching activities has "${taTopic}"`,
      );
    }
  }

  const passed = mismatches.length === 0;
  return {
    check: "weekly_topics_match",
    passed,
    score: passed ? 1 : 0,
    clause: null,
    reason: passed
      ? "Weekly topics are consistent between lesson plan and teaching activities."
      : `Weekly topic mismatches: ${mismatches.join("; ")}`,
    category: "cross_doc",
  };
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export function crossValidate(
  docs: Map<DocType, Record<string, unknown>>,
): HybridCheckResult[] {
  return [
    checkAssessmentWeightsMatch(docs),
    checkCloDefinitionsMatch(docs),
    checkSltConsistent(docs),
    checkWeeklyTopicsMatch(docs),
  ];
}
