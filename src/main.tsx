import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { GENERATOR } from "./config";
import { createEmbedderClient } from "./ml/embedderClient";
import { createGeneratorClient } from "./ml/generatorClient";
import "./ui/fonts.css";
import "./ui/tokens.css";

const embedder = createEmbedderClient();
const generator = createGeneratorClient(GENERATOR.modelId);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App embedder={embedder} generator={generator} />
  </StrictMode>,
);
