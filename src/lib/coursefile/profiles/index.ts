import type { StandardProfile, DocType } from "../types";
import { table4Profile } from "./table4";
import { jsuProfile } from "./jsu";
import { lessonPlanProfile } from "./lesson-plan";
import { textbookProfile } from "./textbook";
import { capProfile } from "./cap";
import { teachingActivitiesProfile } from "./teaching-activities";
import { cqiProfile } from "./cqi";

const profiles: Record<string, StandardProfile> = {
  table4: table4Profile,
  jsu: jsuProfile,
  lesson_plan: lessonPlanProfile,
  textbook: textbookProfile,
  cap: capProfile,
  teaching_activities: teachingActivitiesProfile,
  cqi: cqiProfile,
};

export function getProfile(docType: DocType): StandardProfile {
  const profile = profiles[docType];
  if (!profile) throw new Error(`No standard profile for doc type: ${docType}`);
  return profile;
}

export function hasProfile(docType: DocType): boolean {
  return docType in profiles;
}

export function allProfiles(): StandardProfile[] {
  return Object.values(profiles);
}
