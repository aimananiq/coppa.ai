/** `pnpm eval:routing` — measure the JARVIS router against evals/routing.jsonl. */
import { evaluateRouting, loadRoutingCases } from "@/lib/agents/eval";

const report = evaluateRouting(loadRoutingCases("evals/routing.jsonl"));
console.log(`Routing accuracy: ${report.correct}/${report.total} (${(report.accuracy * 100).toFixed(1)}%)`);
for (const [lang, b] of Object.entries(report.byLang)) console.log(`  ${lang}: ${b.correct}/${b.total}`);
if (report.misses.length) {
  console.log("Misses:");
  for (const m of report.misses) console.log(`  expected ${m.expected.padEnd(9)} got ${m.got.padEnd(9)} — ${m.text}`);
}
