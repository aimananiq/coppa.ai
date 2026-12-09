/**
 * Chart generation for DOCX academic documents.
 * Uses chartjs-node-canvas to produce PNG buffers for embedding in Word files.
 */
/**
 * All imports are dynamic — this module is only usable when
 * chartjs-node-canvas (+ canvas native) is installed.
 */

const WIDTH = 600;
const HEIGHT = 350;

// Design tokens matching the document theme
const PRIMARY = "#1F4E79";
const SECONDARY = "#2E75B6";
const ACCENT = "#C4953A";
const GRID = "#E5E7EB";
const TEXT = "#333333";

async function makeCanvas() {
  const { ChartJSNodeCanvas } = await import("chartjs-node-canvas");
  return new ChartJSNodeCanvas({
    width: WIDTH,
    height: HEIGHT,
    backgroundColour: "white",
    chartCallback: (ChartJS) => {
      ChartJS.defaults.font.family = "Arial";
      ChartJS.defaults.color = TEXT;
    },
  });
}

/**
 * Horizontal bar chart for CLO weighted-mark distribution.
 * Includes a vertical reference line at `equalShare`.
 */
export async function renderCloWeightDistributionChart(
  cloLabels: string[],
  weights: number[],
  equalShare: number,
): Promise<Buffer> {
  const canvas = await makeCanvas();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const config: any = {
    type: "bar",
    data: {
      labels: cloLabels,
      datasets: [
        {
          label: "Weighted Marks (%)",
          data: weights,
          backgroundColor: weights.map((w) =>
            w > equalShare * 1.15
              ? ACCENT
              : w < equalShare * 0.85
                ? SECONDARY
                : PRIMARY,
          ),
          borderColor: PRIMARY,
          borderWidth: 1,
          borderRadius: 3,
        },
        {
          label: `Equal Share (${equalShare}%)`,
          data: cloLabels.map(() => equalShare),
          type: "line",
          borderColor: ACCENT,
          borderWidth: 2,
          borderDash: [6, 4],
          pointRadius: 0,
          fill: false,
        } as unknown as typeof config.data.datasets[number],
      ],
    },
    options: {
      indexAxis: "y",
      responsive: false,
      plugins: {
        legend: {
          position: "bottom",
          labels: { font: { family: "Arial", size: 11 }, padding: 16 },
        },
        title: {
          display: true,
          text: "CLO Weighted Mark Distribution",
          font: { family: "Arial", size: 13, weight: "bold" },
          color: PRIMARY,
          padding: { bottom: 12 },
        },
      },
      scales: {
        x: {
          beginAtZero: true,
          max: Math.max(...weights, equalShare) * 1.2,
          grid: { color: GRID },
          ticks: { font: { family: "Arial", size: 10 } },
          title: {
            display: true,
            text: "Weighted Marks (%)",
            font: { family: "Arial", size: 11 },
          },
        },
        y: {
          grid: { display: false },
          ticks: { font: { family: "Arial", size: 11 } },
        },
      },
    },
  };

  return Buffer.from(await canvas.renderToBuffer(config));
}

/**
 * Bar chart for assessment attainment rates with a 65% benchmark line.
 */
export async function renderAssessmentAttainmentChart(
  assessmentLabels: string[],
  attainmentPcts: number[],
  benchmark: number,
): Promise<Buffer> {
  const canvas = await makeCanvas();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const config: any = {
    type: "bar",
    data: {
      labels: assessmentLabels,
      datasets: [
        {
          label: "Attainment Rate (%)",
          data: attainmentPcts,
          backgroundColor: attainmentPcts.map((p) =>
            p >= benchmark ? PRIMARY : ACCENT,
          ),
          borderColor: attainmentPcts.map((p) =>
            p >= benchmark ? PRIMARY : ACCENT,
          ),
          borderWidth: 1,
          borderRadius: 3,
        },
        {
          label: `Benchmark (${benchmark}%)`,
          data: assessmentLabels.map(() => benchmark),
          type: "line",
          borderColor: "#D32F2F",
          borderWidth: 2,
          borderDash: [6, 4],
          pointRadius: 0,
          fill: false,
        } as unknown as typeof config.data.datasets[number],
      ],
    },
    options: {
      responsive: false,
      plugins: {
        legend: {
          position: "bottom",
          labels: { font: { family: "Arial", size: 11 }, padding: 16 },
        },
        title: {
          display: true,
          text: "CLO Attainment vs Benchmark",
          font: { family: "Arial", size: 13, weight: "bold" },
          color: PRIMARY,
          padding: { bottom: 12 },
        },
      },
      scales: {
        y: {
          beginAtZero: true,
          max: 100,
          grid: { color: GRID },
          ticks: {
            font: { family: "Arial", size: 10 },
            callback: (v) => `${v}%`,
          },
          title: {
            display: true,
            text: "Attainment Rate (%)",
            font: { family: "Arial", size: 11 },
          },
        },
        x: {
          grid: { display: false },
          ticks: { font: { family: "Arial", size: 11 } },
        },
      },
    },
  };

  return Buffer.from(await canvas.renderToBuffer(config));
}

/**
 * Pie chart for SLT (Student Learning Time) distribution.
 */
export async function renderSltDistributionChart(
  labels: string[],
  hours: number[],
): Promise<Buffer> {
  const canvas = await makeCanvas();

  const palette = [
    PRIMARY,
    SECONDARY,
    ACCENT,
    "#4A90D9",
    "#6BAF92",
    "#9C6BAF",
    "#AF8C6B",
    "#6BAFAF",
  ];

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const config: any = {
    type: "pie",
    data: {
      labels,
      datasets: [
        {
          data: hours,
          backgroundColor: palette.slice(0, labels.length),
          borderColor: "white",
          borderWidth: 2,
        },
      ],
    },
    options: {
      responsive: false,
      plugins: {
        legend: {
          position: "right",
          labels: {
            font: { family: "Arial", size: 11 },
            padding: 12,
            generateLabels: (chart) => {
              const data = chart.data;
              if (!data.labels || !data.datasets[0]) return [];
              const total = (data.datasets[0].data as number[]).reduce(
                (s, v) => s + v,
                0,
              );
              return data.labels.map((label, i) => {
                const val = (data.datasets[0]!.data as number[])[i] ?? 0;
                const pct = total > 0 ? Math.round((val / total) * 100) : 0;
                return {
                  text: `${label as string}: ${val}h (${pct}%)`,
                  fillStyle: (palette[i] ?? PRIMARY) as string,
                  strokeStyle: "white",
                  lineWidth: 1,
                  index: i,
                  hidden: false,
                };
              });
            },
          },
        },
        title: {
          display: true,
          text: "Student Learning Time (SLT) Distribution",
          font: { family: "Arial", size: 13, weight: "bold" },
          color: PRIMARY,
          padding: { bottom: 12 },
        },
      },
    },
  };

  return Buffer.from(await canvas.renderToBuffer(config));
}
