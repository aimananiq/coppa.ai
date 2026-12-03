import { describe, expect, it } from "vitest";
import { buildChartUrl } from "@/lib/whatsapp/charts";

describe("chart generation", () => {
  it("builds a horizontal bar chart URL for CLO distribution", () => {
    const url = buildChartUrl("horizontalBar", {
      labels: ["CLO1", "CLO2", "CLO3", "CLO4"],
      data: [32, 18, 22, 28],
      title: "CLO Weighted-Mark Distribution",
    });
    expect(url).toContain("quickchart.io");
    expect(url).toContain("horizontalBar");
  });

  it("builds a bar chart with benchmark line for attainment", () => {
    const url = buildChartUrl("bar", {
      labels: ["CLO1", "CLO2", "CLO3", "CLO4"],
      data: [80.94, 80.07, 79.72, 80.0],
      title: "CLO Attainment",
      benchmark: 65,
    });
    expect(url).toContain("quickchart.io");
    expect(url).toContain("annotation");
  });
});
