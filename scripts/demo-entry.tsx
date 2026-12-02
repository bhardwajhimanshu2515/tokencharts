import { createRoot } from "react-dom/client";
import { examples } from "./examples";

function App() {
  return (
    <div>
      {examples.map((ex) => (
        <section key={ex.id} className="example" id={`ex-${ex.id}`} style={{ width: ex.width ?? 720 }}>
          {ex.element}
        </section>
      ))}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
