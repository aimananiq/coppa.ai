import { chromium } from "@playwright/test";
import { mkdirSync } from "fs";

const PAGES = [
  { name: "local-login", path: "/login" },
  { name: "local-dashboard", path: "/workspace" },
];

const OUT = "/Users/eb/coppa.ai/screenshots";

async function main() {
  const browser = await chromium.connectOverCDP("http://127.0.0.1:9222");
  const context = browser.contexts()[0];
  const page = context.pages()[0] || await context.newPage();

  mkdirSync(OUT, { recursive: true });

  // Desktop view
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const { name, path } of PAGES) {
    console.log(`Screenshotting ${name} (desktop)...`);
    try {
      await page.goto(`http://localhost:3000${path}`, { waitUntil: "domcontentloaded", timeout: 15000 });
      await page.waitForTimeout(2000);
      await page.screenshot({ path: `${OUT}/${name}-desktop.png`, fullPage: true });
      console.log(`  ✓ ${name}-desktop.png`);
    } catch (e) {
      console.error(`  ✗ ${name}: ${e.message}`);
    }
  }

  // Mobile view
  await page.setViewportSize({ width: 375, height: 812 });
  for (const { name, path } of PAGES) {
    console.log(`Screenshotting ${name} (mobile)...`);
    try {
      await page.goto(`http://localhost:3000${path}`, { waitUntil: "domcontentloaded", timeout: 15000 });
      await page.waitForTimeout(2000);
      await page.screenshot({ path: `${OUT}/${name}-mobile.png`, fullPage: true });
      console.log(`  ✓ ${name}-mobile.png`);
    } catch (e) {
      console.error(`  ✗ ${name}: ${e.message}`);
    }
  }

  console.log("Done");
  browser.close();
}

main().catch((e) => { console.error(e); process.exit(1); });
