// 화면 녹화 스크립트가 함께 쓰는 도구: 장면을 모아 GIF로 저장한다.
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Locator, Page } from "playwright-core";
import sharp from "sharp";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const OUT = join(ROOT, "docs/화면-녹화");
export const VIEWPORT = { width: 1120, height: 700 };
// 한 장면을 보여 주는 시간(ms). before는 누를 곳을 표시한 장면, after는 동작한 결과의 장면, last는 GIF의 마지막 장면이다.
// 자막을 읽고 화면에서 바뀐 곳을 찾을 수 있는 길이로 정했다.
export const HOLD = { before: 1600, after: 2200, last: 4500 };

type Frame = { png: Buffer; delay: number };

/** 화면 아래의 자막에 가려지지 않도록 요소를 화면 가운데로 옮긴다. */
export const center = (target: Locator) =>
  target.evaluate((el) => el.scrollIntoView({ block: "center" }));

export class Recorder {
  private frames: Frame[] = [];
  constructor(private page: Page) {}

  async caption(text: string) {
    await this.page.evaluate((t) => {
      let el = document.getElementById("rec-caption");
      if (!el) {
        el = document.createElement("div");
        el.id = "rec-caption";
        el.style.cssText =
          "position:fixed;left:0;right:0;bottom:0;z-index:99999;padding:10px 16px;background:#1f2937;color:#fff;font:600 16px/1.4 Pretendard,sans-serif;";
        document.body.appendChild(el);
      }
      el.textContent = t;
    }, text);
  }

  async shot(delay: number) {
    this.frames.push({ png: await this.page.screenshot({ type: "png" }), delay });
  }

  /** 동작 없이 `target`을 화면 가운데에 두고 장면 하나를 남긴다. */
  async show(text: string, target: Locator, delay = HOLD.after) {
    await target.waitFor();
    await center(target);
    await this.caption(text);
    await this.shot(delay);
  }

  /** 누를 곳을 빨간 테두리로 표시한 장면을 남긴 뒤에 동작을 실행하고, 결과 장면을 남긴다. */
  async step(text: string, target: Locator, action: () => Promise<unknown>, settled?: Locator) {
    await this.caption(text);
    await center(target);
    await target.evaluate((el) => {
      (el as HTMLElement).style.outline = "3px solid #e5484d";
      (el as HTMLElement).style.outlineOffset = "2px";
    });
    await this.shot(HOLD.before);
    await target
      .evaluate((el) => {
        (el as HTMLElement).style.outline = "";
        (el as HTMLElement).style.outlineOffset = "";
      })
      .catch(() => undefined); // 동작 전에 지우며, 화면이 바뀌어 요소가 사라진 경우는 무시한다
    await action();
    if (settled) {
      await settled.waitFor();
      await center(settled);
    }
    await this.caption(text);
    await this.shot(HOLD.after);
  }

  async save(name: string) {
    this.frames[this.frames.length - 1].delay = HOLD.last;
    await sharp(
      this.frames.map((f) => f.png),
      { join: { animated: true } },
    )
      .gif({ delay: this.frames.map((f) => f.delay), loop: 0, effort: 10 })
      .toFile(join(OUT, name));
    console.log(`${name}: ${this.frames.length}장`);
    this.frames = [];
  }
}
