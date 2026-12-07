// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { createEmbedderClient } from "./embedderClient";
import { passageText } from "../core/search/docText";
import type { EmbedRequest, EmbedResponse } from "./embedderCore";

class FakeWorker {
  sent: EmbedRequest[] = [];
  onmessage: ((e: MessageEvent<EmbedResponse>) => void) | null = null;
  onerror: ((e: ErrorEvent) => void) | null = null;
  terminated = false;
  postMessage(m: EmbedRequest) {
    this.sent.push(m);
  }
  terminate() {
    this.terminated = true;
  }
  emit(m: EmbedResponse) {
    this.onmessage?.({ data: m } as MessageEvent<EmbedResponse>);
  }
  fail() {
    this.onerror?.(new Event("error") as ErrorEvent);
  }
}
const asWorker = (f: FakeWorker) => f as unknown as Worker;
const lastEmbed = (f: FakeWorker) => f.sent.at(-1) as Extract<EmbedRequest, { type: "embed" }>;

describe("embedderClient", () => {
  it("walks idle -> loading -> ready and embeds a query", async () => {
    const fake = new FakeWorker();
    const c = createEmbedderClient(() => asWorker(fake));
    expect(c.getState().status).toBe("idle");
    await expect(c.embedQuery("x")).rejects.toThrow("embedder-not-ready");
    c.load();
    expect(c.getState().status).toBe("loading");
    expect(fake.sent[0]).toMatchObject({
      type: "load",
      wasmPaths: expect.stringMatching(/ort\/$/),
    });
    fake.emit({ type: "progress", loaded: 10, total: 100 });
    expect(c.getState()).toMatchObject({ loaded: 10, total: 100 });
    fake.emit({ type: "ready" });
    expect(c.getState().status).toBe("ready");
    const p = c.embedQuery("해커톤");
    expect(lastEmbed(fake)).toMatchObject({ type: "embed", texts: ["query: 해커톤"] });
    fake.emit({ type: "result", id: lastEmbed(fake).id, vectors: [new Float32Array([1, 0])] });
    expect(Array.from(await p)).toEqual([1, 0]);
  });

  it("embeds passages in batches of ADMIN.embedBatch and reports progress", async () => {
    const fake = new FakeWorker();
    const c = createEmbedderClient(() => asWorker(fake));
    await expect(c.embedPassages([])).rejects.toThrow("embedder-not-ready");
    c.load();
    fake.emit({ type: "ready" });
    const docs = Array.from({ length: 10 }, (_, i) => ({ title: `t${i}`, body: null }));
    const progress: number[] = [];
    const p = c.embedPassages(docs, (done) => progress.push(done));
    expect(lastEmbed(fake)).toMatchObject({
      type: "embed",
      texts: docs.slice(0, 8).map(passageText),
    });
    fake.emit({
      type: "result",
      id: lastEmbed(fake).id,
      vectors: docs.slice(0, 8).map(() => new Float32Array([1])),
    });
    await vi.waitFor(() => expect(lastEmbed(fake).texts).toHaveLength(2));
    fake.emit({
      type: "result",
      id: lastEmbed(fake).id,
      vectors: [new Float32Array([1]), new Float32Array([1])],
    });
    expect(await p).toHaveLength(10);
    expect(progress).toEqual([8, 10]);
  });

  it("rejects the whole embedPassages call when a batch errors", async () => {
    const fake = new FakeWorker();
    const c = createEmbedderClient(() => asWorker(fake));
    c.load();
    fake.emit({ type: "ready" });
    const p = c.embedPassages([{ title: "a", body: null }]);
    const assertion = expect(p).rejects.toThrow("bad");
    fake.emit({ type: "error", id: lastEmbed(fake).id, message: "bad" });
    await assertion;
  });

  it("does not create a second worker while loading or ready", () => {
    let made = 0;
    const fake = new FakeWorker();
    const c = createEmbedderClient(() => {
      made++;
      return asWorker(fake);
    });
    c.load();
    c.load();
    fake.emit({ type: "ready" });
    c.load();
    expect(made).toBe(1);
  });

  it("retries with a new worker after failed", async () => {
    const fakes = [new FakeWorker(), new FakeWorker()];
    let made = 0;
    const c = createEmbedderClient(() => asWorker(fakes[made++]));
    c.load();
    fakes[0].emit({ type: "failed", message: "boom" });
    expect(c.getState().status).toBe("failed");
    await expect(c.embedQuery("x")).rejects.toThrow("embedder-not-ready");
    c.load();
    expect(made).toBe(2);
    expect(c.getState().status).toBe("loading");
    expect(fakes[0].terminated).toBe(true);
    expect(fakes[1].sent[0]).toMatchObject({ type: "load" });
  });

  it("treats a worker onerror as failed", () => {
    const fake = new FakeWorker();
    const c = createEmbedderClient(() => asWorker(fake));
    c.load();
    fake.fail();
    expect(c.getState().status).toBe("failed");
  });

  it("treats a throwing worker factory as failed", () => {
    const c = createEmbedderClient(() => {
      throw new Error("no worker");
    });
    c.load();
    expect(c.getState().status).toBe("failed");
  });

  it("rejects pending queries on failed, and only the matching one on error", async () => {
    const fake = new FakeWorker();
    const c = createEmbedderClient(() => asWorker(fake));
    c.load();
    fake.emit({ type: "ready" });
    const p1 = c.embedQuery("a");
    const id1 = lastEmbed(fake).id;
    const p2 = c.embedQuery("b");
    const id2 = lastEmbed(fake).id;
    expect(id1).not.toBe(id2);
    fake.emit({ type: "error", id: id1, message: "bad" });
    await expect(p1).rejects.toThrow("bad");
    fake.emit({ type: "result", id: id2, vectors: [new Float32Array([2])] });
    expect(Array.from(await p2)).toEqual([2]);
    const p3 = c.embedQuery("c");
    fake.emit({ type: "failed", message: "gone" });
    await expect(p3).rejects.toThrow("gone");
    expect(c.getState().status).toBe("failed");
  });

  it("notifies subscribers on every change until unsubscribed", () => {
    const fake = new FakeWorker();
    const c = createEmbedderClient(() => asWorker(fake));
    const seen: string[] = [];
    const off = c.subscribe((s) => seen.push(`${s.status}:${s.loaded}`));
    c.load();
    fake.emit({ type: "progress", loaded: 5, total: 50 });
    off();
    fake.emit({ type: "ready" });
    expect(seen).toEqual(["loading:0", "loading:5"]);
  });

  describe("default worker factory", () => {
    afterEach(() => {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    });

    it("is not evaluated until load()", () => {
      const ctor = vi.fn();
      vi.stubGlobal("Worker", ctor);
      createEmbedderClient();
      expect(ctor).not.toHaveBeenCalled();
    });

    it("starts a module worker from a blob that only imports the absolute worker asset URL", async () => {
      const blobs: Blob[] = [];
      vi.spyOn(URL, "createObjectURL").mockImplementation((b) => {
        blobs.push(b as Blob);
        return "blob:test/1";
      });
      const made: { url: string | URL; opts?: WorkerOptions }[] = [];
      vi.stubGlobal(
        "Worker",
        class extends FakeWorker {
          constructor(url: string | URL, opts?: WorkerOptions) {
            super();
            made.push({ url, opts });
          }
        },
      );
      const c = createEmbedderClient();
      c.load();
      expect(c.getState().status).toBe("loading");
      expect(made).toEqual([{ url: "blob:test/1", opts: { type: "module" } }]);
      expect(blobs).toHaveLength(1);
      expect(blobs[0].type).toBe("text/javascript");
      const m = /^import "([^"]+)";$/.exec(await blobs[0].text());
      expect(m).not.toBeNull();
      const url = new URL(m![1]);
      expect(url.href).toBe(m![1]);
      expect(url.origin).toBe(location.origin);
      expect(url.pathname).toMatch(/embedder\.worker/);
    });
  });
});
