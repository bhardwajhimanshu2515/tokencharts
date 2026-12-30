import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { examples } from "./examples";

const INSTALL = "npm install tokencharts";

function App() {
  const [theme, setTheme] = useState<"light" | "dark">(() =>
    typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light",
  );
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);
  const charts = examples.filter((e) => e.id !== "dashboard");
  const dashboard = examples.find((e) => e.id === "dashboard")!;

  return (
    <div className="page">
      <header className="hero">
        <div className="brand">tokencharts</div>
        <h1>React charts for LLM token usage and cost</h1>
        <p className="lede">
          Token stacks, spend over time, cost by model, budgets, agent-run waterfalls, what-if cost simulation, spike
          detection, wasted spend, live usage and more. Feed it the <code>usage</code> object from OpenAI, Anthropic, Gemini,
          Bedrock or the AI SDK, or your OpenTelemetry traces. No chart library needed.
        </p>
        <div className="actions">
          <code className="install">{INSTALL}</code>
          <a href="https://github.com/bhardwajhimanshu2515/tokencharts">GitHub</a>
          <a href="https://www.npmjs.com/package/tokencharts">npm</a>
          <button type="button" onClick={() => setTheme(theme === "dark" ? "light" : "dark")} aria-pressed={theme === "dark"}>
            {theme === "dark" ? "Light mode" : "Dark mode"}
          </button>
        </div>
        <p className="note">All data on this page is generated. Model prices in the demo are placeholders, not real rates. Hover or tab into any chart; drag across the dashboard to zoom.</p>
      </header>

      <nav className="toc" aria-label="Charts">
        {examples.map((e) => (
          <a key={e.id} href={`#${e.id}`}>
            {e.title.split(" — ")[0]}
          </a>
        ))}
      </nav>

      <section id="dashboard" className="card wide">
        <h2>{dashboard.title}</h2>
        <p>{dashboard.blurb}</p>
        <div className="demo">{dashboard.element}</div>
        <pre>
          <code>{dashboard.code}</code>
        </pre>
      </section>

      <div className="grid">
        {charts.map((e) => (
          <section key={e.id} id={e.id} className={`card${e.width && e.width > 760 ? " wide" : ""}`}>
            <h2>{e.title}</h2>
            <p>{e.blurb}</p>
            <div className="demo">{e.element}</div>
            <details>
              <summary>Code</summary>
              <pre>
                <code>{e.code}</code>
              </pre>
            </details>
          </section>
        ))}
      </div>

      <footer>
        MIT licensed · Made by{" "}
        <a href="https://github.com/bhardwajhimanshu2515">Himanshu Bhardwaj</a>
      </footer>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
