import { chromium } from "playwright";
import { existsSync } from "node:fs";

// Browser tooling is a development dependency, never part of the shipped app.
// CHROME_BIN is optional; otherwise use installed Chrome on Windows or the
// Playwright Chromium installed with `npx playwright install chromium`.
export function launchBrowser(options = {}) {
  const windowsChrome = "C:/Program Files/Google/Chrome/Application/chrome.exe";
  const executablePath = process.env.CHROME_BIN ??
    (process.platform === "win32" && existsSync(windowsChrome) ? windowsChrome : undefined);
  return chromium.launch({ headless: true, executablePath, ...options });
}
export const reviewURL = process.env.REVIEW_URL ?? "http://127.0.0.1:4173/";
