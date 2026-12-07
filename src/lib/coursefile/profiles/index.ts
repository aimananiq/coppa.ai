import type { StandardProfile, DocType } from "../types";
import { table4Profile } from "./table4";
import { jsuProfile } from "./jsu";

const profiles: Record<string, StandardProfile> = {
  table4: table4Profile,
  jsu: jsuProfile,
};

export function getProfile(docType: DocType): StandardProfile {
  const profile = profiles[docType];
  if (!profile) throw new Error(`No standard profile for doc type: ${docType}`);
  return profile;
}

export function hasProfile(docType: DocType): boolean {
  return docType in profiles;
}
