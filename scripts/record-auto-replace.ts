// 선생님용 화면의 초안 자동 교체를 가상 데이터 파일(fixtures/dist/)과 실제 초안 보조 모델로 실행하면서 GIF로 녹화한다.
// 실행: npm run docs:record:auto  (이 PC에 설치된 Chrome을 쓴다)
// WebGPU 사양 조건(src/ml/capability.ts)을 갖춘 PC에서만 녹화되며, 실행할 때마다 초안 보조 모델(GENERATOR.modelId)을 내려받는다.
// 모델의 출력은 실행할 때마다 다를 수 있다. 교체가 한 건도 적용되지 않으면 실패로 끝나므로 다시 실행한다.
import { mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { createServer } from "vite";
import { GENERATOR } from "../src/config";
import { OUT, Recorder, ROOT, VIEWPORT } from "./recording";

const DOWNLOAD_TIMEOUT = Number(process.env.RECORD_DOWNLOAD_TIMEOUT_MS ?? 30 * 60_000); // 모델을 내려받고 속도를 재는 시간
const RUN_TIMEOUT = GENERATOR.timeLimitMs + 30_000; // 자동 교체 한 번의 상한에 여유를 더한 시간

// 시크릿 방식의 임시 저장소는 큰 모델을 담지 못하므로(QuotaExceededError), 디스크의 폴더를 저장소로 쓴다.
// 녹화할 때마다 내려받는 장면부터 담기도록, 실행 전과 후에 이 폴더를 지운다.
const PROFILE = join(ROOT, "node_modules/.cache/gian-record-auto-replace");

const DATA_FILE = join(ROOT, "fixtures/dist/gian-sample-2026-11.json");
// 과거 기안과 주제가 다른 요청이어야 자동 교체가 실행된다(설계 문서 9.4절).
// 데이터 파일에 없는 행사를 새로 여는 경우: 가장 비슷한 과거 기안을 참고하되, 본문에는 과거 주제의 표현이 남는다.
const QUERY = "수학 체험전 운영 계획";
const PAST_TITLE = "2024학년도 과학 탐구 대회 운영 계획";
const NEW_SUBJECT = "수학 체험전";

async function main() {
  mkdirSync(OUT, { recursive: true });
  const server = await createServer({ root: ROOT, logLevel: "error", server: { port: 5197 } });
  await server.listen();
  const base = server.resolvedUrls?.local[0];
  if (!base) throw new Error("dev server did not start");

  rmSync(PROFILE, { recursive: true, force: true });
  const context = await chromium.launchPersistentContext(PROFILE, {
    channel: "chrome",
    headless: true,
    viewport: VIEWPORT,
    locale: "ko-KR",
  });
  try {
    const page = context.pages()[0] ?? (await context.newPage());
    const rec = new Recorder(page);
    const problems: string[] = [];
    page.on("console", (m) => {
      if (m.type() === "error") problems.push(m.text());
    });
    page.on("pageerror", (e) => problems.push(String(e)));
    page.on("requestfailed", (r) =>
      problems.push(`${r.failure()?.errorText ?? "failed"} ${r.url().slice(0, 140)}`),
    );
    context.on("weberror", (e) => problems.push(String(e.error())));
    page.on("worker", (w) =>
      w.on("console", (m) => {
        if (m.type() === "error" || m.type() === "warning")
          problems.push(`worker: ${m.text().slice(0, 300)}`);
      }),
    );
    try {
      const button = (name: string) => page.getByRole("button", { name, exact: true });
      const card = (title: string) =>
        page.locator("section", { has: page.getByText(title, { exact: true }) }).last();

      // 준비(녹화하지 않음): 데이터 파일을 불러오고 검색 모델을 기다린다.
      await page.goto(`${base}#/`);
      await page.getByLabel("데이터 파일 선택 입력", { exact: true }).setInputFiles(DATA_FILE);
      await page.getByRole("textbox", { name: "검색어" }).waitFor();
      const quota = await page.evaluate(() =>
        navigator.storage.estimate().then((e) => Math.round((e.quota ?? 0) / 2 ** 20)),
      );
      console.log(
        `브라우저 저장 공간 한도 ${quota}MB, 모델 ${GENERATOR.downloadMB[GENERATOR.modelId]}MB`,
      );

      // 1. 설정 화면에서 모델을 내려받고 자동 교체를 켠다.
      const settings = page.getByRole("link", { name: "설정", exact: true });
      const auto = card("초안 자동 교체");
      await rec.step(
        "설정 화면을 엽니다",
        settings,
        () => settings.click(),
        button("모델 내려받기"),
      );
      await page.getByText("의미 검색 모델 준비됨").waitFor({ timeout: DOWNLOAD_TIMEOUT }); // 검색 모델을 다 내려받아야 의미 검색을 쓴다
      await rec.step(
        "초안 보조 모델을 내려받습니다(처음 한 번)",
        button("모델 내려받기"),
        () => button("모델 내려받기").click(),
        auto.getByText(/초안 보조 모델 내려받는 중 \d+%/),
      );
      const ready = auto.getByText("초안 보조 모델 준비됨");
      // 내려받기가 오래 걸리므로, 어디까지 진행되었는지 알 수 있게 카드의 글자를 주기적으로 출력한다.
      const progress = setInterval(() => {
        auto
          .innerText()
          .then((text) => console.log(`[진행] ${text.replace(/\s+/g, " ").slice(0, 80)}`))
          .catch(() => undefined);
      }, 20_000);
      try {
        const failed = auto.getByText("초안 보조 모델을 불러오지 못했습니다");
        const state = await Promise.race([
          ready.waitFor({ timeout: DOWNLOAD_TIMEOUT }).then(() => "ready" as const),
          failed.waitFor({ timeout: DOWNLOAD_TIMEOUT }).then(() => "failed" as const),
        ]);
        if (state === "failed") throw new Error("초안 보조 모델을 불러오지 못했습니다.");
      } finally {
        clearInterval(progress);
      }
      await rec.show("내려받기가 끝나면 모델이 준비됩니다", ready);
      const toggle = auto.getByRole("checkbox", { name: "초안을 만든 뒤 자동 교체 실행" });
      if (!(await toggle.isChecked())) {
        await rec.step("자동 교체를 켭니다", toggle, () => toggle.check());
      }
      await rec.save("선생님용-3-자동-교체-켜기.gif");

      // 2. 주제가 다른 기안을 참고해 초안을 만들면 자동 교체가 이어서 실행된다.
      await page.getByRole("link", { name: "기안 작성 도우미", exact: true }).click();
      const box = page.getByRole("textbox", { name: "검색어" });
      await box.fill(QUERY);
      await button("검색").click();
      await page.getByTestId("result-item").filter({ hasText: PAST_TITLE }).first().click();
      const subject = card("이번에 바뀌는 내용").getByRole("textbox").first();
      await rec.step("참고한 기안과 주제가 다르면 주제를 고칩니다", subject, () =>
        subject.fill(NEW_SUBJECT),
      );
      await rec.step(
        "초안을 만들면 자동 교체가 이어서 실행됩니다",
        button("초안 만들기"),
        () => button("초안 만들기").click(),
        page
          .getByText(
            /과거 주제가 남은 표현을 찾는 중입니다|초안 보조 모델을 준비하는 중입니다|이 PC에서 자동 생성/,
          )
          .first(),
      );
      const done = page.getByText("이 PC에서 자동 생성", { exact: true });
      const outcome = await Promise.race([
        done.waitFor({ timeout: RUN_TIMEOUT }).then(() => "done" as const),
        page
          .getByText(/자동으로 바꿀 표현을 찾지 못했습니다|자동 교체를 중지했습니다/)
          .waitFor({ timeout: RUN_TIMEOUT })
          .then(() => "none" as const),
      ]);
      if (outcome !== "done")
        throw new Error("자동 교체가 적용한 표현이 없습니다. 다시 실행해 주세요.");
      await rec.show("바뀐 표현은 초안에 파란색으로 표시됩니다", card("자동으로 바꾼 표현"));
      const list = page.getByRole("list", { name: "자동으로 바꾼 표현" });
      await rec.show("자동으로 바꾼 표현의 목록을 확인합니다", list);
      const count = await list.getByRole("listitem").count();
      const revert = list.getByRole("button", { name: "되돌리기" }).first();
      await rec.step("잘못 바뀐 표현은 [되돌리기]로 되돌립니다", revert, async () => {
        await revert.click();
        if (count > 1)
          await list
            .getByRole("listitem")
            .nth(count - 1)
            .waitFor({ state: "detached" });
      });
      console.log(`적용된 교체 ${count}건`);
      await rec.save("선생님용-4-자동-교체-결과.gif");
    } catch (e) {
      // 실패한 순간의 화면과 브라우저의 오류를 남겨서 원인을 찾을 수 있게 한다.
      const shot = join(tmpdir(), "record-auto-replace-failed.png");
      await page.screenshot({ path: shot });
      console.error(`실패한 화면: ${shot}`);
      for (const p of problems.slice(-15)) console.error(`브라우저: ${p.slice(0, 400)}`);
      throw e;
    }
  } finally {
    await context.close();
    await server.close();
    rmSync(PROFILE, { recursive: true, force: true });
  }
}

await main();
