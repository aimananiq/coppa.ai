import { chromium } from "@playwright/test";
import { mkdirSync } from "fs";

const OUT = "/Users/eb/coppa.ai/screenshots/v2";

async function main() {
  const browser = await chromium.connectOverCDP("http://127.0.0.1:9222");
  const context = browser.contexts()[0];
  const page = context.pages()[0] || await context.newPage();
  mkdirSync(OUT, { recursive: true });

  // Desktop screenshots
  await page.setViewportSize({ width: 1440, height: 900 });
  const desktopPages = [
    { name: "dashboard", path: "/workspace" },
    { name: "coursefiles", path: "/workspace/coursefiles" },
    { name: "coursefile-detail", path: "/workspace/coursefiles/0244c26e-cbac-425f-bf8a-0c4f006ef398" },
    { name: "settings", path: "/workspace/settings" },
  ];
  for (const { name, path } of desktopPages) {
    console.log(`Desktop: ${name}...`);
    try {
      await page.goto(`https://coursefile.ai${path}`, { waitUntil: "domcontentloaded", timeout: 30000 });
      await page.waitForTimeout(2500);
      await page.screenshot({ path: `${OUT}/${name}-desktop.png`, fullPage: true });
      console.log(`  ✓`);
    } catch (e) { console.error(`  ✗ ${e.message}`); }
  }

  // Mobile screenshots
  await page.setViewportSize({ width: 375, height: 812 });
  const mobilePages = [
    { name: "dashboard", path: "/workspace" },
    { name: "documents", path: "/workspace/documents" },
    { name: "coursefiles", path: "/workspace/coursefiles" },
  ];
  for (const { name, path } of mobilePages) {
    console.log(`Mobile: ${name}...`);
    try {
      await page.goto(`https://coursefile.ai${path}`, { waitUntil: "domcontentloaded", timeout: 30000 });
      await page.waitForTimeout(2500);
      await page.screenshot({ path: `${OUT}/${name}-mobile.png`, fullPage: true });
      console.log(`  ✓`);
    } catch (e) { console.error(`  ✗ ${e.message}`); }
  }

  console.log("Done");
  browser.close();
}

main().catch((e) => { console.error(e); process.exit(1); });
