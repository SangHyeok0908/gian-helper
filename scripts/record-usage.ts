// README의 사용 순서를 가상 데이터(fixtures/)로 실행하면서 GIF로 녹화한다.
// 변환·검수 화면은 가상 원문(fixtures/admin/)을, 선생님용 화면은 가상 데이터 파일(fixtures/dist/)을 쓴다.
// 실행: npm run docs:record  (이 PC에 설치된 Chrome을 쓴다)
// 내보내기와 검색은 검색 모델을 모델 저장소에서 내려받으므로 네트워크가 필요하다.
import { mkdirSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type Locator, type Page } from "playwright-core";
import sharp from "sharp";
import { createServer } from "vite";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "docs/화면-녹화");
const VIEWPORT = { width: 1120, height: 700 };
// 한 장면을 보여 주는 시간(ms). before는 누를 곳을 표시한 장면, after는 동작한 결과의 장면, last는 GIF의 마지막 장면이다.
// 자막을 읽고 화면에서 바뀐 곳을 찾을 수 있는 길이로 정했다.
const HOLD = { before: 1600, after: 2200, last: 4500 };
const EXPORT_TIMEOUT = Number(process.env.RECORD_EXPORT_TIMEOUT_MS ?? 5 * 60_000); // 검색 모델을 내려받는 시간을 포함한다

const REGISTER = join(ROOT, "fixtures/admin/register-2026-11.csv");
const SOURCES = join(ROOT, "fixtures/admin/sources");
const TITLE = "2025학년도 2학기 AI 해커톤 운영 계획";
const SUBJECT = "AI 해커톤";
const TYPE = "운영 계획";
const DATA_FILE = join(ROOT, "fixtures/dist/gian-sample-2026-11.json");
// 선생님용 화면의 시나리오: 과거 기안의 제목과 겹치는 낱말이 없는 요청으로 검색해서 의미 검색이 드러나게 한다.
// 이 요청은 키워드 검색으로는 "찾지 못함"이 나오고, 의미 검색으로는 아래 기안이 1위로 나온다.
const QUERY = "선배를 초청해서 직업 이야기를 듣는 강연 계획";
const PAST_TITLE = "2024학년도 진로 특강 운영 계획";
const NEW_SUBJECT = "선배 초청 직업 강연";

type Frame = { png: Buffer; delay: number };

/** 화면 아래의 자막에 가려지지 않도록 요소를 화면 가운데로 옮긴다. */
const center = (target: Locator) => target.evaluate((el) => el.scrollIntoView({ block: "center" }));

class Recorder {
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

  /** 누를 곳을 빨간 테두리로 표시한 장면을 남긴 뒤에 동작을 실행하고, 결과 장면을 남긴다. */
  async step(text: string, target: Locator, action: () => Promise<unknown>, settled?: Locator) {
    await this.caption(text);
    await center(target);
    await target.evaluate((el) => {
      (el as HTMLElement).style.outline = "3px solid #e5484d";
      (el as HTMLElement).style.outlineOffset = "2px";
    });
    await this.shot(HOLD.before);
    await target.evaluate((el) => {
      (el as HTMLElement).style.outline = "";
      (el as HTMLElement).style.outlineOffset = "";
    }).catch(() => undefined); // 동작 전에 지우며, 화면이 바뀌어 요소가 사라진 경우는 무시한다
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
    const file = join(OUT, name);
    await sharp(this.frames.map((f) => f.png), { join: { animated: true } })
      .gif({ delay: this.frames.map((f) => f.delay), loop: 0, effort: 10 })
      .toFile(file);
    console.log(`${name}: ${this.frames.length}장`);
    this.frames = [];
  }
}

/** `root` 아래에서 `text`가 처음 나오는 곳을 선택한다(검수 화면이 선택 영역을 읽는다). */
async function selectText(root: Locator, text: string) {
  await root.evaluate((el, t) => {
    const nodes: Text[] = [];
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) nodes.push(walk.currentNode as Text);
    const at = nodes.map((n) => n.data).join("").indexOf(t);
    if (at < 0) throw new Error(`text not found: ${t}`);
    // 이 함수는 브라우저로 전달되므로, tsx가 이름 붙은 함수에 넣는 도우미(__name)가 생기지 않도록 안쪽에 함수를 두지 않는다.
    const range = document.createRange();
    let rest = at;
    let placedStart = false;
    for (const n of nodes) {
      if (!placedStart && rest <= n.data.length) {
        range.setStart(n, rest);
        placedStart = true;
        rest += t.length;
      }
      if (placedStart && rest <= n.data.length) {
        range.setEnd(n, rest);
        break;
      }
      rest -= n.data.length;
    }
    const sel = document.getSelection() as Selection;
    sel.removeAllRanges();
    sel.addRange(range);
    document.dispatchEvent(new Event("selectionchange"));
  }, text);
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const server = await createServer({ root: ROOT, logLevel: "error", server: { port: 5198 } });
  await server.listen();
  const base = server.resolvedUrls?.local[0];
  if (!base) throw new Error("dev server did not start");

  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const context = await browser.newContext({ viewport: VIEWPORT, locale: "ko-KR", acceptDownloads: true, permissions: ["clipboard-read", "clipboard-write"] });
    const page = await context.newPage();
    const rec = new Recorder(page);
    const problems: string[] = [];
    page.on("console", (m) => { if (m.type() === "error") problems.push(m.text()); });
    page.on("pageerror", (e) => problems.push(String(e)));
    page.on("requestfailed", (r) => problems.push(`${r.failure()?.errorText ?? "failed"} ${r.url()}`));
    try {
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    const nav = (name: string) => page.getByRole("navigation").getByRole("link", { name, exact: true });
    const section = (name: string) => page.locator("section", { has: page.getByRole("heading", { name, exact: true }) });

    await page.goto(`${base}#/admin`);
    await button("문서등록대장 CSV 불러오기").waitFor();

    // 1. 목록과 본문 불러오기 (README 사용 순서의 1~4단계)
    await rec.step("1. 문서등록대장 CSV를 불러옵니다", button("문서등록대장 CSV 불러오기"),
      () => page.getByLabel("문서등록대장 CSV 불러오기 입력", { exact: true }).setInputFiles(REGISTER),
      page.getByText("기안 47건을 목록에 추가했습니다."));
    await rec.step("2. 작업 설정을 엽니다", nav("작업 설정"), () => nav("작업 설정").click(),
      section("데이터 파일 정보").getByLabel("학교 이름", { exact: true }));
    const info = section("데이터 파일 정보");
    await rec.step("2. 데이터 버전을 입력합니다", info.getByLabel("데이터 버전", { exact: true }),
      () => info.getByLabel("데이터 버전", { exact: true }).fill("2026-11"));
    await rec.step("2. 설정을 저장합니다", info.getByRole("button", { name: "저장" }),
      () => info.getByRole("button", { name: "저장" }).click(), page.getByText("저장했습니다."));
    await rec.step("3. 기본 서식을 엽니다", nav("기본 서식"), () => nav("기본 서식").click(), page.getByLabel("유형 이름", { exact: true }));
    await rec.step("3. 기안 유형의 이름을 입력합니다", page.getByLabel("유형 이름", { exact: true }),
      () => page.getByLabel("유형 이름", { exact: true }).fill(TYPE));
    await rec.step("3. 유형을 추가합니다", button("유형 추가"), () => button("유형 추가").click(),
      page.getByText("유형을 추가했습니다."));
    await rec.step("4. 목록으로 돌아갑니다", nav("목록"), () => nav("목록").click(), button("본문 파일 불러오기"));
    await rec.step("4. 본문 파일(.odt)을 한꺼번에 불러옵니다", button("본문 파일 불러오기"),
      () => page.getByLabel("본문 파일 불러오기 입력", { exact: true }).setInputFiles(readdirSync(SOURCES).map((f) => join(SOURCES, f))),
      page.getByText("본문 3건을 넣었습니다."));
    await rec.save("변환-검수-1-목록과-본문-불러오기.gif");

    // 2. 검수 (5단계)
    await rec.step("5. 목록에서 기안 제목을 누릅니다", button(TITLE), () => button(TITLE).click(),
      page.locator("p[data-unit]").first());
    const candidates = section("후보");
    const pii = candidates.getByRole("button", { name: "개인정보 후보 모두 가리기" });
    if (await pii.isEnabled()) {
      await rec.step("5. 개인정보 후보를 가립니다", pii, () => pii.click(), page.getByText("개인정보 후보 0건"));
    }
    const fields = candidates.getByRole("button", { name: "강조 항목 후보 모두 확정" });
    if (await fields.isEnabled()) {
      await rec.step("5. 강조 항목 후보를 확정합니다", fields, () => fields.click(), page.getByText("강조 항목 후보 0건"));
    }
    const title = page.locator('[data-unit="title"]');
    await rec.step("5. 제목에서 주제를 선택합니다", title, () => selectText(title, SUBJECT),
      page.getByText(`선택한 글자: 「${SUBJECT}」`));
    await rec.step("5. 항목 이름과 종류를 정합니다", page.getByLabel("항목 이름", { exact: true }), async () => {
      await page.getByLabel("항목 이름", { exact: true }).fill("행사명");
      await page.getByLabel("항목 종류", { exact: true }).selectOption({ label: "주제" });
    });
    await rec.step("5. 강조 항목으로 지정합니다", button("강조 항목으로 지정"), () => button("강조 항목으로 지정").click(),
      page.getByText(/^같은 표현이 \d+곳 더 있습니다\.$/));
    await rec.step("5. 본문의 같은 표현을 모두 추가합니다", button("모두 추가"), () => button("모두 추가").click());
    await rec.step("5. 기안 유형을 고릅니다", page.getByLabel("기안 유형", { exact: true }),
      () => page.getByLabel("기안 유형", { exact: true }).selectOption({ label: TYPE }));
    await rec.step("5. 검수를 마칩니다", button("검수 완료"), () => button("검수 완료").click(),
      page.getByText("검수를 마쳤습니다."));
    await rec.save("변환-검수-2-검수.gif");

    // 3. 서식 만들기와 내보내기 (6~7단계)
    await rec.step("6. 기본 서식을 엽니다", nav("기본 서식"), () => nav("기본 서식").click(),
      page.getByRole("link", { name: "편집" }).first());
    const edit = page.getByRole("link", { name: "편집" }).first();
    await rec.step("6. 유형의 편집을 엽니다", edit, () => edit.click(), page.getByLabel("검수한 기안에서 가져오기", { exact: true }));
    await rec.step("6. 검수한 기안을 고릅니다", page.getByLabel("검수한 기안에서 가져오기", { exact: true }),
      () => page.getByLabel("검수한 기안에서 가져오기", { exact: true }).selectOption({ label: TITLE }));
    await rec.step("6. 기안을 서식으로 가져옵니다", button("가져오기"), () => button("가져오기").click(),
      page.locator('[data-unit="title"]', { hasText: "○○ 행사" }));
    await rec.step("6. 서식을 저장합니다", button("저장"), () => button("저장").click(), page.getByText("서식을 저장했습니다."));
    await rec.step("7. 내보내기를 엽니다", nav("내보내기"), () => nav("내보내기").click(), page.getByText("내보낼 기안 1건"));
    await rec.step("7. 데이터 파일을 내보냅니다", button("데이터 파일 내보내기"), async () => {
      const download = page.waitForEvent("download", { timeout: EXPORT_TIMEOUT });
      await button("데이터 파일 내보내기").click();
      await download;
    }, page.getByText(/데이터 파일을 내려받았습니다\./));
    await rec.save("변환-검수-3-서식과-내보내기.gif");

    // 선생님용 화면. 자막의 번호는 화면의 카드 번호, README의 사용 순서 번호와 같다.
    const card = (title: string) => page.locator("section", { has: page.getByText(title, { exact: true }) }).last();
    await page.goto(`${base}#/`);
    await button("데이터 파일 선택").waitFor();
    await rec.step("준비. 공유 드라이브에서 받은 데이터 파일을 불러옵니다", button("데이터 파일 선택"),
      () => page.getByLabel("데이터 파일 선택 입력", { exact: true }).setInputFiles(DATA_FILE),
      page.getByRole("textbox", { name: "검색어" }));
    // 검색 모델을 다 내려받아야 의미 검색을 쓴다. 내려받는 중에는 키워드 검색으로 동작한다.
    await page.getByText(/내려받는 중/).first().waitFor({ state: "hidden", timeout: EXPORT_TIMEOUT });
    const box = page.getByRole("textbox", { name: "검색어" });
    await rec.step("1. 작성할 기안을 한 줄로 적습니다. 과거 기안의 제목과 달라도 됩니다", box, () => box.fill(QUERY));
    await rec.step("1. 검색합니다", button("검색"), () => button("검색").click(), page.getByTestId("result-item").first());
    // 입력란의 이름이 기안마다 다르므로, 순위와 관계없이 정해 둔 기안을 고른다.
    const hit = page.getByTestId("result-item").filter({ hasText: PAST_TITLE }).first();
    await rec.step("2. 낱말이 달라도 뜻이 비슷한 과거 기안이 나타납니다", hit, () => hit.click());
    await rec.step("3. 고른 기안의 원문을 확인합니다. 노란색은 바뀌는 값입니다", card("선택한 기안 원문"), async () => undefined);
    await rec.save("선생님용-1-검색과-기안-선택.gif");

    const change = card("이번에 바뀌는 내용");
    const field = (name: string) => change.getByRole("textbox", { name, exact: true });
    await rec.step("4. 주제가 다르므로 행사명을 새 주제로 고칩니다", field("행사명"), () => field("행사명").fill(NEW_SUBJECT));
    await rec.step("4. 이번에 바뀌는 값을 입력합니다", field("일시"), async () => {
      await field("일시").fill("2026. 12. 11.(금) 13:30~15:20");
      await field("대상").fill("2학년 전체 학생 170명");
      await field("장소").fill("시청각실");
    });
    await rec.step("5. 초안을 만듭니다. 비워 둔 값은 [확인 필요]로 표시됩니다", button("초안 만들기"),
      () => button("초안 만들기").click(), page.getByText("치환 초안", { exact: true }).first());
    await rec.step("5. 초안에서 확인이 필요한 부분을 살펴봅니다", card("치환 초안"), async () => undefined);
    await rec.step("5. 본문을 복사해 K-에듀파인에 붙여 넣습니다", button("본문 복사"), () => button("본문 복사").click(),
      page.getByText(/확인이 필요한 부분이 \d+곳 남아 있습니다|본문을 복사했습니다/));
    await rec.save("선생님용-2-초안-만들기와-복사.gif");
    } catch (e) {
      // 실패한 순간의 화면과 브라우저의 오류를 남겨서 원인을 찾을 수 있게 한다.
      const shot = join(tmpdir(), "record-usage-failed.png");
      await page.screenshot({ path: shot });
      console.error(`실패한 화면: ${shot}`);
      for (const p of problems.slice(-10)) console.error(`브라우저: ${p}`);
      throw e;
    }
  } finally {
    await browser.close();
    await server.close();
  }
}

await main();
