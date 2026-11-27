import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { createEmbedderClient } from "./ml/embedderClient";
import "./ui/fonts.css";
import "./ui/tokens.css";

const embedder = createEmbedderClient();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App embedder={embedder} />
  </StrictMode>,
);
