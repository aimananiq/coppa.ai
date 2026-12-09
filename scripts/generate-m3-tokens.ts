import {
  argbFromHex,
  themeFromSourceColor,
  hexFromArgb,
} from "@material/material-color-utilities";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

const SEED = "#014181"; // IUC navy
const OUTPUT = join(process.cwd(), "src", "styles", "tokens.css");

const CUSTOM_COLORS = [
  { name: "accent", value: "#19B5E8", blend: true },
  { name: "verified", value: "#157A50", blend: true },
];

async function main() {
  const theme = themeFromSourceColor(
    argbFromHex(SEED),
    CUSTOM_COLORS.map((c) => ({
      name: c.name,
      value: argbFromHex(c.value),
      blend: c.blend,
    })),
  );

  const lines: string[] = [
    "/* Auto-generated M3 tokens — do not edit manually */",
    "/* Seed: " + SEED + " */",
    "/* Run: npx tsx scripts/generate-m3-tokens.ts */",
    "",
  ];

  function emitScheme(scheme: Record<string, number>, selector: string) {
    lines.push(`${selector} {`);
    for (const [key, argb] of Object.entries(scheme)) {
      const cssName = key.replace(/([a-z])([A-Z])/g, "$1-$2").toLowerCase();
      lines.push(`  --md-sys-color-${cssName}: ${hexFromArgb(argb)};`);
    }
    lines.push("}");
    lines.push("");
  }

  emitScheme(theme.schemes.light.toJSON(), ":root");
  emitScheme(theme.schemes.dark.toJSON(), ":root.dark");

  // Score band custom colours
  lines.push("/* Score bands (custom) */");
  lines.push(":root {");
  lines.push("  --md-score-excellent: #157A50;");
  lines.push("  --md-score-excellent-container: #C2F0D8;");
  lines.push("  --md-score-excellent-on: #0A3D28;");
  lines.push("  --md-score-good: #8A6500;");
  lines.push("  --md-score-good-container: #FFDFA0;");
  lines.push("  --md-score-good-on: #261A00;");
  lines.push("  --md-score-attention: #BA1A1A;");
  lines.push("  --md-score-attention-container: #FFDAD6;");
  lines.push("  --md-score-attention-on: #410002;");
  lines.push("}");
  lines.push(":root.dark {");
  lines.push("  --md-score-excellent: #6CD4A8;");
  lines.push("  --md-score-excellent-container: #0A5C3A;");
  lines.push("  --md-score-excellent-on: #C2F0D8;");
  lines.push("  --md-score-good: #EBC155;");
  lines.push("  --md-score-good-container: #5B4300;");
  lines.push("  --md-score-good-on: #FFDFA0;");
  lines.push("  --md-score-attention: #FFB4AB;");
  lines.push("  --md-score-attention-container: #93000A;");
  lines.push("  --md-score-attention-on: #FFDAD6;");
  lines.push("}");

  writeFileSync(OUTPUT, lines.join("\n") + "\n", "utf-8");
  console.log(`Wrote ${lines.length} lines to ${OUTPUT}`);
}

main().catch(console.error);
