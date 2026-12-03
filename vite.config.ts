import react from "@vitejs/plugin-react";
import { configDefaults, defineConfig, type Plugin } from "vitest/config";

const CSP =
  "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self' https://huggingface.co https://*.huggingface.co https://*.hf.co https://raw.githubusercontent.com; object-src 'none'; base-uri 'self'; form-action 'none'";

// 빌드할 때만 CSP 메타 태그를 넣는다(개발 서버의 HMR에는 적용하지 않는다).
function cspPlugin(): Plugin {
  return {
    name: "inject-csp",
    apply: "build",
    transformIndexHtml() {
      return [
        {
          tag: "meta",
          attrs: { "http-equiv": "Content-Security-Policy", content: CSP },
          injectTo: "head-prepend",
        },
      ];
    },
  };
}

// onnxruntime-web의 wasm은 실행할 때 페이지와 같은 출처의 ort/에서 읽으므로(wasmPaths),
// 번들러가 assets/에 내보내는 사본은 쓰이지 않는다. 메인 번들과 워커 번들 모두에서 제거한다.
function dropBundledOrtWasm(): Plugin {
  return {
    name: "drop-bundled-ort-wasm",
    apply: "build",
    generateBundle(_options, bundle) {
      for (const name of Object.keys(bundle)) {
        if (/(^|\/)ort-wasm-[^/]*\.wasm$/.test(name)) delete bundle[name];
      }
    },
  };
}

export default defineConfig({
  base: "./",
  plugins: [react(), cspPlugin(), dropBundledOrtWasm()],
  worker: { format: "es", plugins: () => [dropBundledOrtWasm()] },
  test: {
    globals: true,
    environment: "node",
    setupFiles: ["./src/test-setup.ts"],
    // 다른 브랜치의 작업 사본(.worktrees/)에 있는 시험은 이 브랜치의 시험에 넣지 않는다.
    exclude: [...configDefaults.exclude, ".worktrees/**"],
  },
});
