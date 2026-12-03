import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const STANDARDS_FILES = [
  "mba1113-course-profile",
  "mba1113-clo-mapping",
  "mba1113-weekly-plan",
  "mba1113-assessment-blueprint",
  "mba1113-attainment-kpi",
  "mba1113-cqi-matrix",
] as const;

type StandardFile = (typeof STANDARDS_FILES)[number];

const cache = new Map<string, string>();

function resolveStandardsDir(): string {
  const cwdPath = join(process.cwd(), "src/lib/whatsapp/standards");
  if (existsSync(cwdPath)) return cwdPath;
  const dirPath = join(new URL(".", import.meta.url).pathname, "standards");
  if (existsSync(dirPath)) return dirPath;
  return cwdPath;
}

export function loadFewShotExample(name: StandardFile): string {
  if (cache.has(name)) return cache.get(name)!;
  const dir = resolveStandardsDir();
  const filePath = join(dir, `${name}.txt`);
  try {
    const content = readFileSync(filePath, "utf-8").trim();
    cache.set(name, content);
    return content;
  } catch {
    return "";
  }
}

const DOC_TYPE_EXAMPLES: Record<string, StandardFile[]> = {
  table4: ["mba1113-course-profile", "mba1113-clo-mapping", "mba1113-assessment-blueprint"],
  lesson_plan: ["mba1113-clo-mapping", "mba1113-weekly-plan", "mba1113-assessment-blueprint"],
  teaching_notes: ["mba1113-clo-mapping", "mba1113-weekly-plan"],
  jsu: ["mba1113-clo-mapping", "mba1113-assessment-blueprint"],
  cap: ["mba1113-course-profile", "mba1113-clo-mapping", "mba1113-assessment-blueprint"],
  teaching_activities: ["mba1113-clo-mapping", "mba1113-weekly-plan"],
  cqi: ["mba1113-clo-mapping", "mba1113-attainment-kpi", "mba1113-cqi-matrix"],
  textbook: ["mba1113-course-profile", "mba1113-clo-mapping", "mba1113-weekly-plan"],
};

export function getFewShotForDocType(docType: string): string {
  const files = DOC_TYPE_EXAMPLES[docType];
  if (!files || files.length === 0) return "";
  const sections = files
    .map((name) => {
      const content = loadFewShotExample(name);
      if (!content) return null;
      const label = name.replace("mba1113-", "").replace(/-/g, " ").toUpperCase();
      return `--- ${label} (MBA1113 Organisational Behaviour) ---\n${content}`;
    })
    .filter(Boolean);
  return sections.length > 0
    ? `\nEXAMPLE OUTPUT from MBA1113 (use this as a reference for structure and quality):\n${sections.join("\n\n")}`
    : "";
}
