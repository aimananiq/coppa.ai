import { describe, expect, it } from "vitest";
import {
  rulesetSchema,
  standardClauseSchema,
  aiPolicyRulesetSchema,
} from "@/lib/standards/schema";

describe("standardClauseSchema", () => {
  it("accepts a valid binary clause", () => {
    const clause = {
      clause: "A1.1.1",
      statement: "CLOs must be clearly stated",
      docTypes: ["table4", "jsu"],
      checkType: "binary",
      validator: "clo_clearly_stated",
      category: "standards",
      weight: 1,
    };
    expect(() => standardClauseSchema.parse(clause)).not.toThrow();
  });

  it("accepts a valid rubric clause", () => {
    const clause = {
      clause: "A2.3.1",
      statement: "Rubric descriptors escalate meaningfully",
      docTypes: ["cap", "lesson_plan"],
      checkType: "rubric",
      validator: "rubric_descriptor_escalation",
      category: "quality",
      weight: 2,
    };
    expect(() => standardClauseSchema.parse(clause)).not.toThrow();
  });

  it("rejects clause with unknown checkType", () => {
    const clause = {
      clause: "A1.1.1",
      statement: "test",
      docTypes: ["table4"],
      checkType: "unknown",
      validator: "test",
      category: "standards",
      weight: 1,
    };
    expect(() => standardClauseSchema.parse(clause)).toThrow();
  });

  it("rejects clause with unknown category", () => {
    const clause = {
      clause: "A1.1.1",
      statement: "test",
      docTypes: ["table4"],
      checkType: "binary",
      validator: "test",
      category: "bogus",
      weight: 1,
    };
    expect(() => standardClauseSchema.parse(clause)).toThrow();
  });
});

describe("rulesetSchema", () => {
  it("accepts a valid ruleset", () => {
    const ruleset = {
      id: "mqa-coppa",
      version: "1.0.0",
      status: "draft_unverified",
      sourceReference: "MQA COPPA 2nd Edition (2024)",
      areas: [
        {
          code: "A1",
          name: "Programme Development and Delivery",
          standards: [
            {
              clause: "A1.1.1",
              statement: "CLOs must be clearly stated",
              docTypes: ["table4"],
              checkType: "binary",
              validator: "clo_clearly_stated",
              category: "standards",
              weight: 1,
            },
          ],
        },
      ],
    };
    expect(() => rulesetSchema.parse(ruleset)).not.toThrow();
  });

  it("rejects ruleset with invalid status", () => {
    const ruleset = {
      id: "test",
      version: "1.0.0",
      status: "invalid_status",
      sourceReference: "test",
      areas: [],
    };
    expect(() => rulesetSchema.parse(ruleset)).toThrow();
  });
});

describe("aiPolicyRulesetSchema", () => {
  it("accepts a valid AI policy ruleset", () => {
    const ruleset = {
      id: "ai-policy",
      version: "1.0.0",
      status: "draft_unverified",
      sourceReference: "Malaysian University AI Policies 2026",
      elements: [
        {
          id: "ai_enhanced_activities",
          name: "AI-Enhanced Learning Activities",
          description: "Course includes activities where students use AI tools",
          scanFields: ["topics.subtopics", "assessments.name"],
          keywords: ["AI", "machine learning", "prompt engineering", "ChatGPT"],
          sources: ["UM AI Policy 2026", "UKM GenAI Guidelines"],
        },
      ],
    };
    expect(() => aiPolicyRulesetSchema.parse(ruleset)).not.toThrow();
  });
});
