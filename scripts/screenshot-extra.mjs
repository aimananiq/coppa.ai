import { chromium } from "@playwright/test";
import { mkdirSync } from "fs";

const PAGES = [
  { name: "coursefile-detail", path: "/workspace/coursefiles/0244c26e-cbac-425f-bf8a-0c4f006ef398" },
  { name: "jarvis-chat", path: "/workspace/agents/jarvis" },
];

const OUT = "/Users/eb/coppa.ai/screenshots";

async function main() {
  const browser = await chromium.connectOverCDP("http://127.0.0.1:9222");
  const context = browser.contexts()[0];
  const page = context.pages()[0] || await context.newPage();
  await page.setViewportSize({ width: 1440, height: 900 });
  mkdirSync(OUT, { recursive: true });

  for (const { name, path } of PAGES) {
    console.log(`Screenshotting ${name}...`);
    try {
      await page.goto(`https://coursefile.ai${path}`, { waitUntil: "domcontentloaded", timeout: 30000 });
      await page.waitForTimeout(4000);
      await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });
      console.log(`  ✓ ${name}.png`);
    } catch (e) {
      console.error(`  ✗ ${name}: ${e.message}`);
    }
  }

  console.log("Done");
  browser.close();
}

main().catch((e) => { console.error(e); process.exit(1); });
