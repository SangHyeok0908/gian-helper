import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

// Prints the parsed document number and blocks to the terminal only; writes nothing.
const path = process.argv[2];
if (!path) {
  console.error('usage: npx tsx scripts/inspect-odt.ts "<file.odt>"');
  process.exit(1);
}
const { JSDOM } = createRequire(import.meta.url)("jsdom") as {
  JSDOM: new (html: string) => { window: { DOMParser: typeof DOMParser } };
};
globalThis.DOMParser = new JSDOM("").window.DOMParser;
const { odtToContent } = await import("../src/input/odt");
const { body, docNumber } = odtToContent(new Uint8Array(readFileSync(path)));
console.log("docNumber:", docNumber);
body.forEach((b, i) => console.log(i, JSON.stringify(b)));
