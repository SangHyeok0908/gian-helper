// A worker loaded from its own network URL takes its CSP from that response's headers, which a
// <meta> tag cannot supply. A blob worker inherits the page's policy instead, so the worker starts
// from a one-line blob module that imports the real worker module by its absolute URL. Inside the
// imported module import.meta.url is still the asset's own URL, so its relative imports still work.
// The blob URL is never revoked (one ~100-byte blob per load attempt): revoking it right after
// `new Worker` could race the worker's own fetch of the blob.
export function workerFromAsset(assetUrl: string): Worker {
  const absolute = new URL(assetUrl, document.baseURI).href;
  const blob = new Blob([`import ${JSON.stringify(absolute)};`], { type: "text/javascript" });
  return new Worker(URL.createObjectURL(blob), { type: "module" });
}
