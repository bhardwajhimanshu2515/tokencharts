import { build } from "esbuild";
import { chromium } from "playwright";
import { mkdirSync, writeFileSync, copyFileSync } from "node:fs";
import { resolve } from "node:path";
import { examples } from "./examples";

const root = resolve(import.meta.dirname, "..");
const out = resolve(root, "docs/images");
const tmp = resolve(root, ".demo");
mkdirSync(out, { recursive: true });
mkdirSync(tmp, { recursive: true });

await build({
  entryPoints: [resolve(root, "scripts/demo-entry.tsx")],
  bundle: true,
  outfile: resolve(tmp, "bundle.js"),
  format: "iife",
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' },
  logLevel: "warning",
});
copyFileSync(resolve(root, "src/styles.css"), resolve(tmp, "styles.css"));
writeFileSync(
  resolve(tmp, "index.html"),
  `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="styles.css">
<style>
  body { margin: 0; background: var(--tc-surface); }
  .example { padding: 24px; box-sizing: content-box; background: var(--tc-surface); margin-bottom: 40px; }
  [data-theme="dark"] body { background: #0b0b0b; }
</style></head><body><div id="root"></div><script src="bundle.js"></script></body></html>`,
);

const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome" });
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 }, deviceScaleFactor: 2 });
const errors: string[] = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
await page.goto("file://" + resolve(tmp, "index.html"));
await page.waitForSelector("#ex-dashboard");
await page.waitForTimeout(300);

for (const ex of examples) {
  const el = page.locator(`#ex-${ex.id}`);
  await page.mouse.move(0, 0);
  await el.screenshot({ path: resolve(out, `${ex.id}.png`) });
  if (ex.hover) {
    const target = el.locator(ex.hover.selector).nth(ex.hover.index);
    await target.hover();
    await page.waitForTimeout(100);
    await el.screenshot({ path: resolve(out, `${ex.id}-hover.png`) });
  }
  console.log("✓", ex.id);
}

// Dark mode
await page.mouse.move(0, 0);
await page.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"));
await page.waitForTimeout(100);
await page.locator("#ex-dashboard").screenshot({ path: resolve(out, "dashboard-dark.png") });
console.log("✓ dashboard-dark");

await browser.close();
if (errors.length) {
  console.error("Browser errors:\n" + errors.join("\n"));
  process.exit(1);
}
