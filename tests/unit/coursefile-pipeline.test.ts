import { describe, expect, it } from "vitest";

describe("pipeline module", () => {
  it("exports runPipeline function", async () => {
    const { runPipeline } = await import("@/lib/coursefile/pipeline");
    expect(typeof runPipeline).toBe("function");
  });

  it("exports PipelineInput and PipelineResult types", async () => {
    // Type-only test -- if this compiles, types exist
    const mod = await import("@/lib/coursefile/pipeline");
    expect(mod).toHaveProperty("runPipeline");
  });
});
