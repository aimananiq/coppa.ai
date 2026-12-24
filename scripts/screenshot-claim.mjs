import { chromium } from "@playwright/test";
import { mkdirSync } from "fs";

const OUT = "/Users/eb/coppa.ai/screenshots";

async function main() {
  const browser = await chromium.connectOverCDP("http://127.0.0.1:9222");
  const context = browser.contexts()[0];
  const page = context.pages()[0] || await context.newPage();
  await page.setViewportSize({ width: 1440, height: 900 });
  mkdirSync(OUT, { recursive: true });

  // Test the claim page
  console.log("Screenshotting claim page...");
  await page.goto("https://coursefile.ai/claim/cPbVveOhssS6FYNmTbNjvyTW_gLSAZ76", { waitUntil: "domcontentloaded", timeout: 15000 });
  await page.waitForTimeout(2000);
  await page.screenshot({ path: `${OUT}/claim-page.png`, fullPage: true });
  console.log("  ✓ claim-page.png");

  console.log("Done");
  browser.close();
}

main().catch((e) => { console.error(e); process.exit(1); });
