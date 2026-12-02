// Builds the static demo website into docs/ (served by GitHub Pages from /docs).
import { build } from "esbuild";
import { copyFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const docs = resolve(root, "docs");

await build({
  entryPoints: [resolve(root, "scripts/site.tsx")],
  bundle: true,
  minify: true,
  outfile: resolve(docs, "demo.js"),
  format: "iife",
  jsx: "automatic",
  target: "es2019",
  define: { "process.env.NODE_ENV": '"production"' },
  logLevel: "warning",
});
copyFileSync(resolve(root, "src/styles.css"), resolve(docs, "tokencharts.css"));
writeFileSync(resolve(docs, ".nojekyll"), "");
writeFileSync(
  resolve(docs, "index.html"),
  `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>tokencharts — React charts for LLM token usage and cost</title>
<meta name="description" content="React charts for LLM token usage and cost: tokens, spend, cost by model, budgets, context window, rate limits, cache savings and latency.">
<meta property="og:title" content="tokencharts">
<meta property="og:description" content="React charts for LLM token usage and cost.">
<meta property="og:image" content="images/dashboard.png">
<link rel="stylesheet" href="tokencharts.css">
<style>
  * { box-sizing: border-box; }
  body { margin: 0; font-family: var(--tc-font); background: var(--page, #f9f9f9); color: var(--tc-text-primary); }
  :root[data-theme="dark"] { --page: #0b0b0b; }
  .page { max-width: 1240px; margin: 0 auto; padding: 48px 24px 64px; }
  .hero h1 { font-size: 40px; line-height: 1.1; margin: 8px 0 12px; letter-spacing: -0.02em; }
  .brand { font-weight: 700; color: var(--tc-series-1); }
  .lede { font-size: 17px; line-height: 1.55; color: var(--tc-text-secondary); max-width: 760px; margin: 0 0 20px; }
  .note { font-size: 13px; color: var(--tc-text-secondary); }
  .actions { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
  .actions a, .actions button { font: inherit; font-size: 14px; padding: 8px 14px; border-radius: 8px; border: 1px solid var(--tc-border); background: var(--tc-surface); color: var(--tc-text-primary); text-decoration: none; cursor: pointer; }
  .install { font-size: 14px; padding: 9px 14px; border-radius: 8px; background: var(--tc-text-primary); color: var(--tc-surface); }
  .toc { display: flex; flex-wrap: wrap; gap: 6px 14px; margin: 28px 0; font-size: 13px; }
  .toc a { color: var(--tc-text-secondary); }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(520px, 100%), 1fr)); gap: 20px; margin-top: 20px; }
  .card { background: var(--tc-surface); border: 1px solid var(--tc-border); border-radius: 14px; padding: 22px; min-width: 0; scroll-margin-top: 16px; }
  .card.wide { grid-column: 1 / -1; }
  .card h2 { font-size: 17px; margin: 0 0 4px; }
  .card > p { font-size: 14px; color: var(--tc-text-secondary); margin: 0 0 16px; line-height: 1.5; }
  .demo { margin-bottom: 12px; }
  pre { margin: 0; padding: 14px; border-radius: 10px; background: var(--code, #f3f4f6); overflow: auto; font-size: 12.5px; line-height: 1.5; }
  :root[data-theme="dark"] pre { --code: #222; }
  summary { cursor: pointer; font-size: 13px; color: var(--tc-text-secondary); margin-bottom: 8px; }
  a { color: var(--tc-series-1); }
  footer { margin-top: 48px; font-size: 13px; color: var(--tc-text-secondary); }
  @media (max-width: 600px) { .grid { grid-template-columns: 1fr; } .hero h1 { font-size: 30px; } }
</style>
</head>
<body>
<div id="root"></div>
<script src="demo.js"></script>
</body>
</html>
`,
);
console.log("Built docs/index.html");
