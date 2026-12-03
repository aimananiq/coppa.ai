/**
 * Chart generation via QuickChart.io API.
 * Returns a URL that serves a PNG chart image.
 */

interface ChartOptions {
  labels: string[];
  data: number[];
  title: string;
  benchmark?: number;
  colors?: string[];
}

const QUICKCHART_BASE = "https://quickchart.io/chart";
const IUC_BLUE = "#2E5984";

export function buildChartUrl(type: "bar" | "horizontalBar", options: ChartOptions): string {
  const { labels, data, title, benchmark, colors } = options;

  const datasets: Record<string, unknown>[] = [{
    label: title,
    data,
    backgroundColor: colors ?? data.map(() => IUC_BLUE),
    borderColor: colors ?? data.map(() => IUC_BLUE),
    borderWidth: 1,
  }];

  const annotations: Record<string, unknown> = {};
  if (benchmark != null) {
    annotations.line1 = {
      type: "line",
      mode: type === "horizontalBar" ? "vertical" : "horizontal",
      scaleID: type === "horizontalBar" ? "x-axis-0" : "y-axis-0",
      value: benchmark,
      borderColor: "#FF6384",
      borderWidth: 2,
      borderDash: [6, 4],
      label: { enabled: true, content: `${benchmark}% benchmark`, position: "end" },
    };
  }

  const config = {
    type,
    data: { labels, datasets },
    options: {
      title: { display: true, text: title, fontSize: 14 },
      legend: { display: false },
      plugins: { annotation: { annotations } },
      scales: type === "horizontalBar"
        ? { xAxes: [{ ticks: { beginAtZero: true } }] }
        : { yAxes: [{ ticks: { beginAtZero: true, max: 100 } }] },
    },
  };

  const params = new URLSearchParams({
    c: JSON.stringify(config),
    w: "600",
    h: "400",
    f: "png",
  });

  return `${QUICKCHART_BASE}?${params.toString()}`;
}

export async function downloadChartImage(url: string): Promise<Buffer> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Chart download failed: ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}
