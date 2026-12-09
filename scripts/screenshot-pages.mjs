import { chromium } from "@playwright/test";
import { mkdirSync } from "fs";

const PAGES = [
  { name: "dashboard", path: "/workspace" },
  { name: "coursefiles", path: "/workspace/coursefiles" },
  { name: "coursefile-detail", path: "/workspace/coursefiles/0244c26e-cbac-425f-bf8a-0c4f006ef398" },
  { name: "documents", path: "/workspace/documents" },
  { name: "programmes", path: "/workspace/programmes" },
  { name: "settings", path: "/workspace/settings" },
  { name: "settings-ai", path: "/workspace/settings/ai" },
  { name: "settings-whatsapp", path: "/workspace/settings/whatsapp" },
];

const OUT = "/Users/eb/coppa.ai/screenshots";

async function main() {
  const browser = await chromium.connectOverCDP("http://127.0.0.1:9222");
  const context = browser.contexts()[0];
  if (!context) throw new Error("No browser context found");

  const page = context.pages()[0] || await context.newPage();
  await page.setViewportSize({ width: 1440, height: 900 });

  mkdirSync(OUT, { recursive: true });

  for (const { name, path } of PAGES) {
    console.log(`Screenshotting ${name}...`);
    try {
      await page.goto(`https://coursefile.ai${path}`, { waitUntil: "networkidle", timeout: 30000 });
      await page.waitForTimeout(2000);
      await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });
      console.log(`  ✓ ${name}.png`);
    } catch (e) {
      console.error(`  ✗ ${name}: ${e.message}`);
    }
  }

  console.log(`\nDone — ${PAGES.length} screenshots in ${OUT}`);
  browser.close();
}

main().catch((e) => { console.error(e); process.exit(1); });
