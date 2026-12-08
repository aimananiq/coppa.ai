import { z } from "zod/v4";
import { DOC_TYPES } from "@/lib/coursefile/types";

export const standardClauseSchema = z.object({
  clause: z.string().min(1),
  statement: z.string().min(1),
  docTypes: z.array(z.enum(DOC_TYPES as [string, ...string[]])).min(1),
  checkType: z.enum(["binary", "rubric"]),
  validator: z.string().min(1),
  category: z.enum(["structural", "standards", "quality"]),
  weight: z.number().int().positive().default(1),
});

export type StandardClause = z.infer<typeof standardClauseSchema>;

export const standardAreaSchema = z.object({
  code: z.string().min(1),
  name: z.string().min(1),
  standards: z.array(standardClauseSchema).min(1),
});

export type StandardArea = z.infer<typeof standardAreaSchema>;

export const rulesetSchema = z.object({
  id: z.string().min(1),
  version: z.string().regex(/^\d+\.\d+\.\d+$/),
  status: z.enum(["draft_unverified", "verified", "retired"]),
  sourceReference: z.string().min(1),
  areas: z.array(standardAreaSchema),
});

export type Ruleset = z.infer<typeof rulesetSchema>;

export const aiPolicyElementSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().min(1),
  scanFields: z.array(z.string()),
  keywords: z.array(z.string()).min(1),
  sources: z.array(z.string()),
});

export type AiPolicyElement = z.infer<typeof aiPolicyElementSchema>;

export const aiPolicyRulesetSchema = z.object({
  id: z.string().min(1),
  version: z.string().regex(/^\d+\.\d+\.\d+$/),
  status: z.enum(["draft_unverified", "verified", "retired"]),
  sourceReference: z.string().min(1),
  elements: z.array(aiPolicyElementSchema).min(1),
});

export type AiPolicyRuleset = z.infer<typeof aiPolicyRulesetSchema>;
