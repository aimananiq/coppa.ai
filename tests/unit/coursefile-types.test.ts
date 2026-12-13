import { describe, expect, it } from "vitest";
import { type SectionSpec } from "@/lib/coursefile/types";

describe("SectionSpec", () => {
  it("accepts outputColumns and outputExample", () => {
    const spec: SectionSpec = {
      id: "test",
      required: true,
      type: "table",
      outputColumns: [
        { key: "week", label: "Week" },
        { key: "topic", label: "Topic" },
      ],
      outputExample: [{ week: 1, topic: "Intro" }],
      prompt: "Generate a weekly plan",
    };
    expect(spec.outputColumns).toHaveLength(2);
    expect(spec.outputColumns![0]!.key).toBe("week");
  });

  it("accepts outputKey for prose sections", () => {
    const spec: SectionSpec = {
      id: "synopsis",
      required: true,
      type: "prose",
      outputKey: "synopsis_text",
      outputExample: "A course covering...",
      prompt: "Write a synopsis",
    };
    expect(spec.outputKey).toBe("synopsis_text");
  });
});
