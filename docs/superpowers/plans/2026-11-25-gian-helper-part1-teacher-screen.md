# 기안 작성 도우미 1부: 핵심 모듈과 선생님용 화면 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 가상 기안 데이터 파일을 불러와서 검색, 치환 초안, 검토 표시, 표 복사, senGPT용 프롬프트, 평가까지 끝까지 동작하는 선생님용 정적 웹페이지를 만든다.

**Architecture:** 화면과 무관한 순수 로직을 `src/core/`에 두고, 임베딩 모델은 `src/ml/`의 Web Worker에서 실행하며, 데이터는 `src/storage/`가 IndexedDB에 보관한다. React 화면(`src/ui/`)은 이 세 계층을 조합하기만 한다. `core`는 브라우저와 Node 양쪽에서 실행되어, 화면과 평가 스크립트가 같은 코드를 사용한다.

**Tech Stack:** Node 23, Vite 8, React 19, TypeScript 7, Vitest 5(+ jsdom, Testing Library), zod 4, idb 8(+ fake-indexeddb), @huggingface/transformers 4, tsx.

**Spec:** `docs/superpowers/specs/2026-11-25-gian-helper-design.md` (이 계획은 14절의 구축 순서 1만 다룬다. 변환·검수 화면(`#/admin`)과 브라우저 모델의 자동 교체, PC 사양 검사, `#/eval`은 2부와 3부의 계획에서 다룬다.)

## Global Constraints

- 기안 본문, 요청 문장, 초안을 네트워크로 전송하지 않는다. 네트워크 요청은 웹페이지 자신과 모델 저장소(`https://huggingface.co/`와 그 하위 도메인)에만 허용한다.
- 라이브러리, 글꼴, 아이콘, ONNX 실행 파일(wasm)을 모두 빌드 결과물에 포함한다. 외부 CDN 요청은 0건이어야 한다.
- `src/core/`는 DOM, 네트워크, IndexedDB를 사용하지 않는다.
- 위치(`start`, `end`)는 UTF-16 코드 단위이며 `end`는 포함하지 않는다. 하나의 위치는 글자 단위(제목, 문단 하나, 표의 칸 하나) 하나를 넘지 않는다.
- 학교 이름은 코드에 넣지 않고 데이터 파일의 `school`에서만 읽는다. 가상 데이터의 학교 이름은 `가상고등학교`이다.
- 사용 기록에 요청 문장과 초안의 글자를 저장하지 않는다.
- 화면 이동은 해시 경로(`#/`, `#/settings`)만 사용한다. 특수한 응답 헤더(COOP/COEP)가 있어야 동작하는 기능은 사용하지 않는다.
- 대상 브라우저는 Windows의 최신 Chrome과 Edge이다.
- 화면의 문구는 이 계획과 설계 문서에 적힌 한국어 문구를 글자 그대로 사용한다.
- `@huggingface/transformers` 4와 Vite 8의 세부 API는 설치된 패키지의 타입 정의와 README로 확인한 뒤에 사용한다.
- 기획서 PDF는 커밋하지 않는다(`.gitignore`). 원격 저장소로 올리거나 배포하는 작업은 이 계획에 포함하지 않으며, 사용자가 따로 지시한다.

## Review Focus

설계 문서가 암시하지만 놓치기 쉬운 입력과 상황이다. 각 항목의 시험은 괄호 안의 Task에 포함되어 있다.

1. 데이터 파일이 아닌 파일(깨진 JSON, 다른 JSON, `formatVersion: 2`)을 선택하면, 기존 데이터를 유지하고 이유를 표시해야 한다. (Task 2, Task 11)
2. 빈 요청, 공백뿐인 요청, 한 글자 요청에서 오류 없이 "찾지 못함"으로 처리되어야 한다. (Task 6, Task 12)
3. 입력값에 `<`, `&`, 탭, 줄바꿈이 들어 있어도 초안의 구조와 복사되는 HTML이 깨지지 않아야 한다. (Task 4, Task 7)
4. 본문에 이모지처럼 UTF-16 두 단위를 차지하는 글자가 있어도 강조 위치가 어긋나지 않아야 한다. (Task 2, Task 5)
5. IndexedDB를 열 수 없거나 클립보드 쓰기가 거부되어도, 화면이 멈추지 않고 안내를 표시해야 한다. (Task 11, Task 13)

## File Structure

```
index.html                     진입 문서
vite.config.ts                 base "./", 빌드 시 CSP 메타 태그 삽입, worker 형식 es
scripts/copy-ort.mjs           ONNX wasm 파일을 public/ort/로 복사
scripts/build-fixture.ts       가상 기안 → 벡터 계산 → fixtures/dist/gian-sample-2026-11.json
scripts/eval-search.ts         검색 적중률 출력
public/paste-test.html, .js    표 붙여넣기 시험 페이지
fixtures/lib/markup.ts         {{key|값}} 표기 → 위치 계산
fixtures/authoring/*.ts        가상 기안 36건, 기안 유형 3개
fixtures/queries.json          시험 요청 35건
src/config.ts                  설정 상수
src/core/types.ts              데이터 형식의 타입과 상수
src/core/units.ts              글자 단위 읽기와 쓰기
src/core/dataFile.ts           검증, 벡터 인코딩
src/core/schoolYear.ts         학년도 계산
src/core/josa.ts               조사 맞춤
src/core/substitute.ts         치환 초안
src/core/review.ts             미입력과 과거 값 잔류 탐지
src/core/segments.ts           강조 구간 분할
src/core/search/{docText,keyword,vector,rank}.ts
src/core/prompt.ts             senGPT용 프롬프트
src/core/clipboardFormat.ts    HTML과 탭 구분 글자
src/core/draftEdit.ts          초안의 문단과 표 편집
src/core/usage.ts              사용 기록의 타입
src/ml/embedderCore.ts         Transformers.js 호출 (Node와 Worker 공용)
src/ml/embedder.worker.ts      Worker 진입점
src/ml/embedderClient.ts       화면에서 사용하는 클라이언트
src/storage/teacherDb.ts       IndexedDB
src/ui/tokens.css, components/ 시안의 로컬 컴포넌트
src/ui/useHashRoute.ts, App.tsx, main.tsx
src/ui/teacher/                TopBar, SetupScreen, SettingsScreen, WriteScreen, useWriteSession,
                               RequestCard, ResultList, SourceView, BlockView, ChangeInputs, TypePicker,
                               DraftCard, DraftEditor
```

시험 파일은 대상 파일의 옆에 `*.test.ts(x)`로 둔다. 화면 시험 파일의 첫 줄에는 `// @vitest-environment jsdom`을 적는다.

---

### Task 1: 프로젝트 골격과 표 붙여넣기 시험 페이지

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `.gitignore`, `src/main.tsx`, `src/App.tsx`, `src/config.ts`, `src/config.test.ts`, `scripts/copy-ort.mjs`, `public/paste-test.html`, `public/paste-test.js`

**Interfaces:**
- Produces: npm 스크립트 `dev`, `build`(`tsc --noEmit && vite build`), `test`(`vitest run`), `fixture:build`, `eval:search`. `src/config.ts`의 아래 상수.

```ts
export const SUPPORTED_FORMAT_VERSION = 1;
export const EMBEDDING = { model: "Xenova/multilingual-e5-small", dtype: "q8", dim: 384, textRule: "v1", remoteHost: "https://huggingface.co/" } as const;
export const SEARCH = {
  semanticWeight: 0.7, keywordWeight: 0.3, minResults: 3, maxResults: 5, bodyChars: 500,
  thresholds: { semantic: { high: 0.70, medium: 0.60 }, keyword: { high: 0.60, medium: 0.30 } }, // 초깃값. Task 14에서 보정
} as const;
export const SENGPT_URL = "";
```

- [ ] **Step 1: 저장소와 의존성 준비.** `git init`을 실행하고, `.gitignore`에 `node_modules`, `dist`, `public/ort`, `*.pdf`를 적는다. 의존성은 `react react-dom zod idb @huggingface/transformers`를, 개발 의존성은 `vite @vitejs/plugin-react typescript vitest jsdom @testing-library/react @testing-library/user-event fake-indexeddb tsx @types/react @types/react-dom @types/node`를 설치한다.
- [ ] **Step 2: 실패하는 시험 작성** (`src/config.test.ts`)

```ts
import { EMBEDDING, SEARCH, SUPPORTED_FORMAT_VERSION } from "./config";
test("설정 상수", () => {
  expect(SUPPORTED_FORMAT_VERSION).toBe(1);
  expect(EMBEDDING.model).toBe("Xenova/multilingual-e5-small");
  expect(EMBEDDING.dim).toBe(384);
  expect(SEARCH.semanticWeight + SEARCH.keywordWeight).toBeCloseTo(1);
});
```

- [ ] **Step 3:** `npm test`를 실행하여 `./config`를 찾지 못해 실패하는 것을 확인한다.
- [ ] **Step 4: `src/config.ts`와 설정 파일 작성.** `vite.config.ts`는 `base: "./"`, `worker: { format: "es" }`, Vitest의 기본 환경 `node`를 설정하고, `transformIndexHtml`에서 **빌드할 때만** 아래 CSP 메타 태그를 삽입하는 플러그인을 포함한다(개발 서버의 HMR에는 적용하지 않는다).

```
default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self' https://huggingface.co https://*.huggingface.co https://*.hf.co; object-src 'none'; base-uri 'self'
```

- [ ] **Step 5: `scripts/copy-ort.mjs` 작성.** `@huggingface/transformers`가 의존하는 `onnxruntime-web`의 `dist/`를 `createRequire`로 찾아서(패키지에 고정된 버전을 사용해야 한다) `.wasm`과 `.mjs` 파일을 `public/ort/`로 복사한다. `package.json`의 `predev`와 `prebuild`에 연결한다.
- [ ] **Step 6: 시험 페이지 작성.** `public/paste-test.html`은 문단 2개와 표 1개(머리글 줄, 병합된 칸 `colSpan=2` 포함)를 보여 주고, [표가 포함된 본문 복사] 버튼을 둔다. `public/paste-test.js`는 `navigator.clipboard.write([new ClipboardItem({ "text/html": …, "text/plain": … })])`로 같은 내용을 기록한다. HTML은 `<p>`와 `<table border="1" style="border-collapse:collapse">`로 구성하고, 일반 글자는 칸을 탭으로 구분한다. 스크립트는 인라인으로 넣지 않는다(CSP).
- [ ] **Step 7:** `src/App.tsx`는 "기안 작성 도우미"라는 제목만 렌더링한다. `npm test`(PASS), `npm run build`(오류 없음)를 실행하고, `dist/index.html`에 CSP 메타 태그가 있는지, `dist/ort/`에 wasm 파일이 있는지 확인한다.
- [ ] **Step 8: Commit** `chore: scaffold project with paste test page`

> 이 Task가 끝나면 사용자에게 알린다. 학교 PC에서 `paste-test.html`을 `https://` 주소로 열어 K-에듀파인 기안 프로그램에 붙여 넣는 확인은 배포가 필요하므로 사용자의 지시를 받아서 진행한다. 결과가 "표로 들어가지 않음"이면 Task 7의 HTML 마크업과 설계 문서 4.5절을 다시 검토해야 한다.

---

### Task 2: 데이터 형식의 타입, 글자 단위, 검증

**Files:**
- Create: `src/core/types.ts`, `src/core/units.ts`, `src/core/units.test.ts`, `src/core/dataFile.ts`, `src/core/dataFile.test.ts`

**Interfaces:**
- Produces:

```ts
// types.ts
export type FieldKind = "schoolYear" | "subject" | "datetime" | "amount" | "count" | "text";
export type MaskCategory = "name" | "phone" | "account" | "email" | "rrn" | "address";
export interface Cell { text: string; colSpan?: number; rowSpan?: number; header?: boolean }
export interface ParagraphBlock { type: "p"; text: string }
export interface TableBlock { type: "table"; rows: Cell[][] }
export type Block = ParagraphBlock | TableBlock;
export type UnitRef = { in: "title" } | { in: "body"; block: number; cell?: [number, number] };
export type Loc = UnitRef & { start: number; end: number };
export interface Field { key: string; kind: FieldKind; label: string; fill: "auto" | "input"; original: string; spans: Loc[] }
export type Mask = Loc & { category: MaskCategory };
export interface Content { title: string; body: Block[] | null; fields: Field[]; masks?: Mask[] }
export interface GianDocument extends Content { id: string; docNumber?: string; schoolYear: number; producedOn?: string; department?: string; typeId: string; vector: string }
export interface DocType { id: string; name: string; template: { title: string; body: Block[]; fields: Field[] } }
export interface EmbeddingInfo { model: string; dtype: string; dim: number; encoding: "base64-float32le"; textRule: string }
export interface DataFile { format: "gian-data"; formatVersion: number; dataVersion: string; school: string; createdAt: string; embedding: EmbeddingInfo; docTypes: DocType[]; documents: GianDocument[] }
export interface Draft { title: string; body: Block[] }
export const MISSING = "[확인 필요]";
export const MASK_TOKENS: Record<MaskCategory, string> = { name: "○○○", phone: "[전화번호]", account: "[계좌번호]", email: "[이메일]", rrn: "[주민등록번호]", address: "[주소]" };

// units.ts  (content는 { title: string; body: Block[] | null } 형태면 된다)
export function listUnits(content: { title: string; body: Block[] | null }): UnitRef[]; // 제목, 본문 순서대로, 표는 줄 우선
export function getUnitText(content, ref: UnitRef): string;          // 없는 위치면 RangeError
export function setUnitText<T extends { title: string; body: Block[] | null }>(content: T, ref: UnitRef, text: string): T; // 복사본 반환
export function unitKey(ref: UnitRef): string;                       // "title" | "b3" | "b4:2:1"

// dataFile.ts
export type DataFileErrorCode = "not-json-object" | "not-gian-data" | "newer-version" | "invalid-shape" | "span-out-of-range" | "span-mismatch" | "span-overlap" | "mask-mismatch" | "duplicate-id" | "unknown-type" | "bad-vector";
export interface DataFileError { code: DataFileErrorCode; path: string; message: string } // message는 화면에 그대로 표시하는 한국어
export type ParseResult = { ok: true; data: DataFile } | { ok: false; errors: DataFileError[] };
export function parseDataFile(json: unknown): ParseResult;
export function validateContent(content: Content, path: string): DataFileError[]; // 위치 범위, original 일치, 겹침, 가림 표지 일치
export function encodeVector(v: Float32Array): string;
export function decodeVector(b64: string, dim: number): Float32Array; // 길이가 다르면 RangeError
export function embeddingMatches(info: EmbeddingInfo): boolean;      // config의 EMBEDDING과 model, dtype, dim, textRule이 같은지
export function formatDataVersion(v: string): string;                 // "2026-11" → "2026년 11월 버전"
```

- [ ] **Step 1: 실패하는 시험 작성.** 아래 단언을 포함한다.

```ts
// units.test.ts
const c = { title: "제목", body: [{ type: "p", text: "가" }, { type: "table", rows: [[{ text: "a" }, { text: "b" }], [{ text: "c", colSpan: 2 }]] }] as Block[] };
expect(listUnits(c).map(unitKey)).toEqual(["title", "b0", "b1:0:0", "b1:0:1", "b1:1:0"]);
expect(getUnitText(c, { in: "body", block: 1, cell: [1, 0] })).toBe("c");
expect(() => getUnitText(c, { in: "body", block: 9 })).toThrow(RangeError);
const c2 = setUnitText(c, { in: "body", block: 1, cell: [0, 1] }, "B");
expect(getUnitText(c2, { in: "body", block: 1, cell: [0, 1] })).toBe("B");
expect(getUnitText(c, { in: "body", block: 1, cell: [0, 1] })).toBe("b"); // 원본 불변
expect(listUnits({ title: "t", body: null }).map(unitKey)).toEqual(["title"]);

// dataFile.test.ts  (minimal()은 문서 1건, 유형 1개인 유효한 DataFile을 만드는 시험용 함수)
expect(parseDataFile(minimal()).ok).toBe(true);
expect(codes(parseDataFile("문자열"))).toEqual(["not-json-object"]);
expect(codes(parseDataFile({ hello: 1 }))).toEqual(["not-gian-data"]);
expect(codes(parseDataFile({ ...minimal(), formatVersion: 2 }))).toEqual(["newer-version"]);
// newer-version의 message는 "웹페이지를 새로 고친 뒤 다시 시도해 주세요"를 포함
// 위치가 글자 길이를 넘음 → "span-out-of-range", 위치의 글자가 original과 다름 → "span-mismatch"
// 같은 글자 단위에서 두 위치가 겹침 → "span-overlap", 가림 위치의 글자가 MASK_TOKENS와 다름 → "mask-mismatch"
// 같은 id의 문서 2건 → "duplicate-id", 없는 typeId → "unknown-type", vector의 길이가 dim과 다름 → "bad-vector"
// body가 null인 문서(목록만 있는 기안)는 유효
// 이모지: 제목 "🎉2025 행사"에서 original "2025"의 위치는 start 2, end 6이어야 유효 (start 1은 span-mismatch)
const v = new Float32Array([0.5, -0.25, 1]);
expect(Array.from(decodeVector(encodeVector(v), 3))).toEqual([0.5, -0.25, 1]);
expect(() => decodeVector(encodeVector(v), 384)).toThrow(RangeError);
expect(formatDataVersion("2026-11")).toBe("2026년 11월 버전");
```

- [ ] **Step 2:** `npx vitest run src/core/units.test.ts src/core/dataFile.test.ts`가 모듈 없음으로 실패하는 것을 확인한다.
- [ ] **Step 3: 구현.** 형태 검사는 zod 스키마로, 의미 검사는 `validateContent`로 수행한다. `parseDataFile`은 `format` 확인 → `formatVersion` 확인 → 형태 → 의미의 순서로 검사하고, 앞 단계에서 실패하면 뒤 단계를 건너뛴다. 기본 서식(`docTypes[].template`)에도 `validateContent`를 적용한다.
- [ ] **Step 4:** 같은 명령으로 PASS를 확인한다.
- [ ] **Step 5: Commit** `feat(core): data file types, text units and validation`

---

### Task 3: 가상 기안 작성 표기와 기준 문서

**Files:**
- Create: `fixtures/lib/markup.ts`, `fixtures/lib/markup.test.ts`, `fixtures/authoring/reference.ts`

**Interfaces:**
- Consumes: Task 2의 타입과 `validateContent`.
- Produces:

```ts
// markup.ts — 표기: {{key|과거 값}} 은 강조 항목, [[category]] 는 가림 표지
export type AuthoredCell = string | { text: string; colSpan?: number; rowSpan?: number; header?: boolean };
export type AuthoredBlock = string | { table: AuthoredCell[][] };
export interface AuthoredFieldDef { key: string; kind: FieldKind; label: string; fill: "auto" | "input" }
export interface AuthoredDoc { id: string; schoolYear: number; typeId: string; department?: string; producedOn?: string; docNumber?: string; fields: AuthoredFieldDef[]; title: string; body: AuthoredBlock[] | null }
export function buildContent(a: { fields: AuthoredFieldDef[]; title: string; body: AuthoredBlock[] | null }): Content; // 선언되지 않은 key, 같은 key인데 값이 다른 표기는 Error
export function buildDocument(a: AuthoredDoc): GianDocument; // vector는 ""

// reference.ts
export const hackathon: AuthoredDoc; // 아래 내용 그대로
```

`hackathon`의 내용(시안의 예시에 표와 담당 교사 줄을 더한 것)은 다음과 같다.

```ts
export const hackathon: AuthoredDoc = {
  id: "d-0001", schoolYear: 2025, typeId: "event-plan", department: "창의융합부", producedOn: "2025-09-01",
  fields: [
    { key: "schoolYear", kind: "schoolYear", label: "학년도", fill: "auto" },
    { key: "subject", kind: "subject", label: "행사명", fill: "input" },
    { key: "datetime", kind: "datetime", label: "일시", fill: "input" },
    { key: "audience", kind: "count", label: "대상", fill: "input" },
    { key: "budget", kind: "amount", label: "소요 예산", fill: "input" },
  ],
  title: "{{schoolYear|2025}}학년도 2학기 {{subject|AI 해커톤}} 운영 계획",
  body: [
    "1. 관련: {{schoolYear|2025}}학년도 학교교육계획",
    "{{schoolYear|2025}}학년도 2학기 {{subject|AI 해커톤}}을 다음과 같이 운영하고자 합니다.",
    "  가. 일시: {{datetime|2025. 9. 12.(금) 13:00~17:00}}",
    "  나. 대상: {{audience|1~2학년 희망 학생 40명}}",
    "  다. 장소: AI 융합교실",
    "  라. 소요 예산: {{budget|1,200,000원}}",
    { table: [
      [{ text: "항목", header: true }, { text: "산출 내역", header: true }, { text: "금액", header: true }],
      ["간식비", "5,000원 × 40명", "200,000원"],
      ["운영비", "재료 및 시상", "1,000,000원"],
      [{ text: "합계", colSpan: 2 }, "{{budget|1,200,000원}}"],
    ] },
    "  마. 담당 교사: [[name]]",
    "붙임  운영 계획서 1부.  끝.",
  ],
};
```

- [ ] **Step 1: 실패하는 시험 작성**

```ts
const d = buildDocument(hackathon);
expect(d.title).toBe("2025학년도 2학기 AI 해커톤 운영 계획");
expect(d.body![1]).toEqual({ type: "p", text: "2025학년도 2학기 AI 해커톤을 다음과 같이 운영하고자 합니다." });
expect(d.fields.find(f => f.key === "schoolYear")!.spans).toEqual([
  { in: "title", start: 0, end: 4 }, { in: "body", block: 0, start: 7, end: 11 }, { in: "body", block: 1, start: 0, end: 4 },
]);
expect(d.fields.find(f => f.key === "budget")!.spans).toEqual([
  { in: "body", block: 5, start: 12, end: 22 }, { in: "body", block: 6, cell: [3, 1], start: 0, end: 10 },
]);
expect(d.body![7]).toEqual({ type: "p", text: "  마. 담당 교사: ○○○" });
expect(d.masks).toEqual([{ in: "body", block: 7, start: 12, end: 15, category: "name" }]);
expect(validateContent(d, "d-0001")).toEqual([]);
expect(() => buildContent({ fields: [], title: "{{x|1}}", body: [] })).toThrow();
```

- [ ] **Step 2:** 실패를 확인한다. **Step 3:** 구현한다. **Step 4:** PASS를 확인한다.
- [ ] **Step 5: Commit** `feat(fixtures): authoring markup and reference document`

---

### Task 4: 학년도, 조사, 치환 초안

**Files:**
- Create: `src/core/schoolYear.ts`, `src/core/josa.ts`, `src/core/substitute.ts`와 각 파일의 `.test.ts`

**Interfaces:**
- Consumes: Task 2의 타입과 `units.ts`, Task 3의 `hackathon`.
- Produces:

```ts
export function schoolYearOf(date: Date): number;              // 3월 1일 시작. 1~2월은 전년도 (지역 시간 기준)
export function fixJosa(replacement: string, following: string): string; // 고친 following을 반환
export interface DraftInput { values: Record<string, string>; subjectConfirmed: boolean; schoolYear: number }
export interface SubstituteResult { draft: Draft; leftovers: string[]; oldSubject: string | null; newSubject: string | null; subjectChanged: boolean }
export type Source = { title: string; body: Block[]; fields: Field[]; schoolYear?: number };
export function initialValues(fields: Field[]): Record<string, string>; // subject는 original, 그 밖의 input 항목은 ""
export function substitute(source: Source, input: DraftInput): SubstituteResult;
```

규칙은 설계 문서 9.1절을 따르며, 그 문서가 정하지 않은 부분은 다음과 같이 정한다.

- 입력값은 치환하기 전에 탭과 줄바꿈을 공백 하나로 바꾸고 앞뒤 공백을 제거한다. 결과가 빈 문자열이면 미입력으로 처리한다.
- `leftovers`에는 (가) 새 값이 `original`과 다른 모든 항목의 `original`, (나) `subjectConfirmed`가 `false`이고 값이 `original`과 같은 `subject` 항목의 `original`, (다) `schoolYear` 항목이 없는 문서에서 `source.schoolYear`가 `input.schoolYear`와 다를 때 그 연도 숫자를 넣는다. 중복은 제거한다.
- `subjectChanged`는 `subject` 항목의 새 값이 비어 있지 않고 `original`과 다를 때 `true`이다.
- `fixJosa`는 `following`이 `을|를|은|는|이|가|와|과|으로|로`로 시작하고 그 뒤가 문자열의 끝, 공백, `.,)` 중 하나일 때만 고친다. `replacement`의 마지막 글자가 한글 음절(가~힣)이 아니면 고치지 않는다. `으로/로`는 받침이 없거나 ㄹ 받침이면 `로`, 그 밖에는 `으로`이다.

- [ ] **Step 1: 실패하는 시험 작성**

```ts
expect(schoolYearOf(new Date(2026, 10, 25))).toBe(2026);
expect(schoolYearOf(new Date(2027, 1, 28))).toBe(2026);
expect(schoolYearOf(new Date(2027, 2, 1))).toBe(2027);

expect(fixJosa("코딩 캠프", "을 다음과")).toBe("를 다음과");
expect(fixJosa("진로 특강", "를 운영")).toBe("을 운영");
expect(fixJosa("서울", "으로 이동")).toBe("로 이동");
expect(fixJosa("강당", "로 이동")).toBe("으로 이동");
expect(fixJosa("캠프", "이다")).toBe("이다");            // 조사 뒤가 공백이 아님
expect(fixJosa("2026", "을 다음과")).toBe("을 다음과");  // 한글이 아님
expect(fixJosa("[확인 필요]", "을 ")).toBe("을 ");

const src = buildDocument(hackathon) as Source;
const base = { ...initialValues(src.fields), datetime: "2026. 12. 11.(금) 13:00~17:00", audience: "1~2학년 희망 학생 48명" };
const r = substitute(src, { values: base, subjectConfirmed: true, schoolYear: 2026 });
expect(r.draft.title).toBe("2026학년도 2학기 AI 해커톤 운영 계획");
expect(texts(r.draft, [0, 1, 2, 3, 5])).toEqual([
  "1. 관련: 2026학년도 학교교육계획",
  "2026학년도 2학기 AI 해커톤을 다음과 같이 운영하고자 합니다.",
  "  가. 일시: 2026. 12. 11.(금) 13:00~17:00",
  "  나. 대상: 1~2학년 희망 학생 48명",
  "  라. 소요 예산: [확인 필요]",
]);
expect(cell(r.draft, 6, 3, 1)).toBe("[확인 필요]");
expect(cell(r.draft, 6, 1, 1)).toBe("5,000원 × 40명"); // 강조 항목이 아닌 칸은 그대로
expect(r.leftovers).toEqual(expect.arrayContaining(["2025", "2025. 9. 12.(금) 13:00~17:00", "1~2학년 희망 학생 40명", "1,200,000원"]));
expect(r.leftovers).not.toContain("AI 해커톤");
expect(r.subjectChanged).toBe(false);

const unconfirmed = substitute(src, { values: base, subjectConfirmed: false, schoolYear: 2026 });
expect(unconfirmed.leftovers).toContain("AI 해커톤");

const changed = substitute(src, { values: { ...base, subject: "코딩 캠프" }, subjectConfirmed: false, schoolYear: 2026 });
expect(changed.draft.title).toBe("2026학년도 2학기 코딩 캠프 운영 계획");
expect(texts(changed.draft, [1])).toEqual(["2026학년도 2학기 코딩 캠프를 다음과 같이 운영하고자 합니다."]);
expect(changed).toMatchObject({ subjectChanged: true, oldSubject: "AI 해커톤", newSubject: "코딩 캠프" });

const odd = substitute(src, { values: { ...base, audience: " <b>1학년</b>\t&\n30명 " }, subjectConfirmed: true, schoolYear: 2026 });
expect(texts(odd.draft, [3])).toEqual(["  나. 대상: <b>1학년</b> & 30명"]);
expect(odd.draft.body.length).toBe(src.body.length); // 문단의 수가 늘지 않음
expect(src.body[0]).toEqual({ type: "p", text: "1. 관련: 2025학년도 학교교육계획" }); // 원본 불변
```

- [ ] **Step 2:** 실패를 확인한다.
- [ ] **Step 3: 구현.** 글자 단위마다 위치를 `start`의 내림차순으로 처리해야 앞쪽 위치가 밀리지 않는다.
- [ ] **Step 4:** PASS를 확인한다.
- [ ] **Step 5: Commit** `feat(core): school year, josa and substitution draft`

---

### Task 5: 검토 표시

**Files:**
- Create: `src/core/review.ts`, `src/core/segments.ts`와 각 파일의 `.test.ts`

**Interfaces:**
- Consumes: Task 2, Task 4.
- Produces:

```ts
export type FindingKind = "missing" | "leftover";
export interface Finding { kind: FindingKind; unit: UnitRef; start: number; end: number; text: string }
export function review(draft: Draft, leftovers: string[]): Finding[]; // 글자 단위의 순서, 그 안에서는 start의 오름차순
export function summarize(findings: Finding[]): { missing: number; leftover: number };
export interface Range { start: number; end: number; kind: "field" | "missing" | "leftover" }
export interface Segment { text: string; kind: Range["kind"] | null }
export function toSegments(text: string, ranges: Range[]): Segment[]; // 겹치지 않는 ranges를 받아 text 전체를 빠짐없이 분할
```

`missing`은 `MISSING`과 `MASK_TOKENS`의 모든 값을 찾는다. `leftover`는 `leftovers`의 각 문자열을 찾되, 빈 문자열은 무시한다. 두 결과가 겹치면 `missing`을 남기고, `leftover`끼리 겹치면 긴 쪽을 남긴다.

- [ ] **Step 1: 실패하는 시험 작성**

```ts
// Task 4의 r, unconfirmed를 다시 만든다
expect(summarize(review(r.draft, r.leftovers))).toEqual({ missing: 3, leftover: 0 });     // [확인 필요] 2곳 + ○○○ 1곳
expect(summarize(review(unconfirmed.draft, unconfirmed.leftovers))).toEqual({ missing: 3, leftover: 2 }); // 제목과 문단의 "AI 해커톤"
const f = review(r.draft, r.leftovers).find(x => x.unit.in === "body" && "cell" in x.unit && x.unit.cell)!;
expect(f).toMatchObject({ kind: "missing", unit: { in: "body", block: 6, cell: [3, 1] }, start: 0, end: 7 }); // "[확인 필요]"는 7글자
// 선생님이 초안을 고쳐서 과거 값을 다시 적은 경우에도 찾는다
const edited = { ...r.draft, body: [{ type: "p", text: "일시는 2025. 9. 12.(금) 13:00~17:00" } as Block] };
expect(review(edited, r.leftovers).map(x => x.kind)).toEqual(["leftover"]);
// 이모지 뒤의 위치
expect(review({ title: "🎉 [확인 필요]", body: [] }, [])[0]).toMatchObject({ start: 3, end: 10 }); // 이모지는 UTF-16 두 단위
expect(review({ title: "a", body: [] }, [""])).toEqual([]);
expect(toSegments("가나다라", [{ start: 1, end: 3, kind: "missing" }])).toEqual([
  { text: "가", kind: null }, { text: "나다", kind: "missing" }, { text: "라", kind: null },
]);
expect(toSegments("", [])).toEqual([]);
```

- [ ] **Step 2:** 실패 확인. **Step 3:** 구현. **Step 4:** PASS 확인.
- [ ] **Step 5: Commit** `feat(core): review findings and highlight segments`

---

### Task 6: 검색의 핵심 로직

**Files:**
- Create: `src/core/search/docText.ts`, `keyword.ts`, `vector.ts`, `rank.ts`와 `src/core/search/search.test.ts`

**Interfaces:**
- Consumes: Task 1의 `SEARCH`, `EMBEDDING`, Task 2의 타입과 `decodeVector`.
- Produces:

```ts
export function flattenBody(body: Block[] | null): string;     // 문단은 "\n"으로, 표의 칸은 공백으로 잇는다. null이면 ""
export function passageText(doc: { title: string; body: Block[] | null }): string; // `passage: ${title}\n${flattenBody(body).slice(0, SEARCH.bodyChars)}` (textRule "v1")
export function queryText(query: string): string;              // `query: ${query.trim()}`
export function normalize(text: string): string;               // NFC, 소문자, 공백과 문장 부호 제거
export function keywordScore(query: string, docText: string): number; // 0~1
export function cosine(a: Float32Array, b: Float32Array): number;
export interface IndexedDoc { id: string; text: string; vector: Float32Array | null } // text = title + "\n" + flattenBody(body)
export function buildIndex(docs: GianDocument[], useVectors: boolean): IndexedDoc[];
export interface SearchHit { docId: string; score: number; level: "high" | "medium" }
export interface SearchOutcome { mode: "semantic" | "keyword"; hits: SearchHit[]; noMatch: boolean }
export function rankDocuments(args: { query: string; queryVector: Float32Array | null; index: IndexedDoc[] }): SearchOutcome;
```

- `keywordScore`: 정규화한 요청의 글자 2개 묶음의 집합을 Q, 정규화한 문서 글자의 묶음 집합을 D라고 할 때 `|Q ∩ D| / |Q|`이다. 정규화한 요청이 한 글자이면 문서에 그 글자가 있을 때 1, 없으면 0이다. 정규화한 요청이 비어 있으면 0이다.
- `rankDocuments`: `queryVector`가 있고 색인의 모든 문서에 벡터가 있으면 `mode`는 `"semantic"`이고 점수는 `semanticWeight × cosine + keywordWeight × keywordScore`이다. 그렇지 않으면 `mode`는 `"keyword"`이고 점수는 `keywordScore`이다. 해당 `mode`의 기준값을 사용한다.
- 가장 높은 점수가 `medium` 기준값보다 낮거나 정규화한 요청이 비어 있으면 `{ hits: [], noMatch: true }`이다. 그 밖에는 점수의 내림차순으로 `medium` 이상인 문서를 최대 `maxResults`건 담고, `minResults`건에 못 미치면 다음 순위의 문서로 채운다(문서가 부족하면 있는 만큼). `level`은 `high` 기준값 이상이면 `"high"`, 그 밖에는 `"medium"`이다.

- [ ] **Step 1: 실패하는 시험 작성**

```ts
expect(flattenBody([{ type: "p", text: "가" }, { type: "table", rows: [[{ text: "a" }, { text: "b" }]] }])).toBe("가\na b");
expect(passageText({ title: "제목", body: null })).toBe("passage: 제목\n");
expect(queryText("  해커톤 ")).toBe("query: 해커톤");
expect(keywordScore("AI 해커톤 운영", "2025학년도 AI 해커톤 운영 계획")).toBe(1);
expect(keywordScore("해커톤", "진로 특강 결과 보고")).toBe(0);
expect(keywordScore("", "문서")).toBe(0);
expect(keywordScore("   ", "문서")).toBe(0);
expect(keywordScore("강", "강사 수당")).toBe(1);
expect(cosine(new Float32Array([1, 0]), new Float32Array([0, 1]))).toBe(0);

const idx = (texts: string[]) => texts.map((t, i) => ({ id: `d${i}`, text: t, vector: null }));
const five = idx(["AI 해커톤 운영 계획", "AI 해커톤 결과 보고", "코딩 캠프 운영 계획", "강사 수당 지급 품의", "물품 구입 품의"]);
const out = rankDocuments({ query: "AI 해커톤 운영 계획", queryVector: null, index: five });
expect(out.mode).toBe("keyword");
expect(out.hits[0]).toMatchObject({ docId: "d0", level: "high" });
expect(out.hits.length).toBeGreaterThanOrEqual(3);
expect(out.hits.length).toBeLessThanOrEqual(5);
expect(rankDocuments({ query: "급식실 방역", queryVector: null, index: five })).toMatchObject({ hits: [], noMatch: true });
expect(rankDocuments({ query: " ", queryVector: null, index: five }).noMatch).toBe(true);
expect(rankDocuments({ query: "해커톤", queryVector: null, index: [] }).noMatch).toBe(true);
// 벡터가 있으면 semantic: 글자가 겹치지 않아도 벡터가 같은 문서가 1위
const v = (x: number, y: number) => new Float32Array([x, y]);
const sem = [{ id: "a", text: "전혀 다른 글자", vector: v(1, 0) }, { id: "b", text: "코딩 대회", vector: v(0, 1) }];
expect(rankDocuments({ query: "코딩 대회", queryVector: v(1, 0), index: sem })).toMatchObject({ mode: "semantic", hits: [{ docId: "a" }, { docId: "b" }] });
```

- [ ] **Step 2:** 실패 확인. **Step 3:** 구현. **Step 4:** PASS 확인.
- [ ] **Step 5: Commit** `feat(core): keyword, vector and ranking for search`

---

### Task 7: 프롬프트, 복사 형식, 초안 편집

**Files:**
- Create: `src/core/prompt.ts`, `src/core/clipboardFormat.ts`, `src/core/draftEdit.ts`와 각 파일의 `.test.ts`

**Interfaces:**
- Consumes: Task 2의 타입.
- Produces:

```ts
export function bodyToMarkdown(body: Block[]): string; // 문단은 그대로, 표는 마크다운 표(첫 줄을 머리글로, 칸의 "|"는 "\|"로, 병합된 칸은 빈 칸으로 채움)
export function buildSenGptPrompt(a: { request: string; oldSubject: string | null; newSubject: string | null; subjectChanged: boolean; draft: Draft }): string;
export function bodyToHtml(body: Block[]): string;     // <p>와 <table border="1" style="border-collapse:collapse">, th/td, colspan/rowspan
export function bodyToPlain(body: Block[]): string;    // 문단은 한 줄, 표의 칸은 "\t", 줄은 "\n". 칸 안의 탭과 줄바꿈은 공백으로
export function replaceParagraph(body: Block[], block: number, text: string): Block[]; // "\n"으로 나누어 문단 여러 개로. ""이면 그 문단을 삭제
export function setCellText(body: Block[], block: number, cell: [number, number], text: string): Block[];
export function canEditRow(table: TableBlock, row: number): boolean; // 그 줄의 칸이나 그 줄을 덮는 위쪽 칸에 rowSpan > 1이 있으면 false
export function insertRowAfter(body: Block[], block: number, row: number): Block[]; // 기준 줄과 같은 칸 구성(colSpan 유지, header 제외), 글자는 ""
export function deleteRow(body: Block[], block: number, row: number): Block[];      // 줄이 하나뿐이면 표 전체를 삭제
```

`bodyToHtml`은 `&`, `<`, `>`, `"`를 이스케이프하고, 문단 앞의 공백은 `&nbsp;`로 바꾸어 들여쓰기를 유지한다. 프롬프트의 문구는 아래와 같으며, `{…}`만 값으로 바꾼다. `subjectChanged`가 `false`이면 규칙 2를 `2. 어색한 표현이 있으면 문장 구조를 유지한 채로 다듬습니다. 그 밖의 내용은 바꾸지 않습니다.`로 바꾼다.

```
당신은 학교 공문(기안문) 작성을 돕는 도우미입니다. 아래 초안을 다음 규칙에 따라 고쳐 주세요.

규칙
1. 공문의 서식, 항목 번호, 문장 구조, 표의 구조를 그대로 유지합니다.
2. 과거 주제("{oldSubject}")와 관련된 표현이 남아 있으면 새 주제("{newSubject}")에 맞게 고칩니다. 그 밖의 내용은 바꾸지 않습니다.
3. "[확인 필요]"와 "○○○", "[전화번호]"처럼 가려진 표지는 그대로 둡니다.
4. 초안에 없는 내용을 새로 추가하지 않습니다.
5. 고친 초안 전체만 출력합니다.

작성하려는 기안: {request}

초안
제목: {draft.title}

{bodyToMarkdown(draft.body)}
```

- [ ] **Step 1: 실패하는 시험 작성**

```ts
const body: Block[] = [
  { type: "p", text: "  가. 대상: <1학년> & 2학년" },
  { type: "table", rows: [[{ text: "항목", header: true }, { text: "금액", header: true }], [{ text: "합계", colSpan: 2 }], [{ text: "a|b" }, { text: "1\t2\n3" }]] },
];
expect(bodyToHtml(body)).toContain("<p>&nbsp;&nbsp;가. 대상: &lt;1학년&gt; &amp; 2학년</p>");
expect(bodyToHtml(body)).toContain("<th>항목</th>");
expect(bodyToHtml(body)).toContain('<td colspan="2">합계</td>');
expect(bodyToPlain(body)).toBe("  가. 대상: <1학년> & 2학년\n항목\t금액\n합계\na|b\t1 2 3");
expect(bodyToMarkdown(body)).toContain("| 항목 | 금액 |\n| --- | --- |\n| 합계 |  |\n| a\\|b | 1 2 3 |");
const p = buildSenGptPrompt({ request: "코딩 캠프 운영 계획", oldSubject: "AI 해커톤", newSubject: "코딩 캠프", subjectChanged: true, draft: { title: "제목", body } });
expect(p).toContain('과거 주제("AI 해커톤")'); expect(p).toContain("작성하려는 기안: 코딩 캠프 운영 계획"); expect(p).toContain("제목: 제목");
expect(buildSenGptPrompt({ request: "r", oldSubject: null, newSubject: null, subjectChanged: false, draft: { title: "t", body: [] } })).toContain("2. 어색한 표현이 있으면");

expect(replaceParagraph(body, 0, "한 줄\n두 줄").slice(0, 2)).toEqual([{ type: "p", text: "한 줄" }, { type: "p", text: "두 줄" }]);
expect(replaceParagraph(body, 0, "").length).toBe(1);
const t = body[1] as TableBlock;
expect(canEditRow(t, 1)).toBe(true);
expect((insertRowAfter(body, 1, 1)[1] as TableBlock).rows[2]).toEqual([{ text: "", colSpan: 2 }]);
expect((deleteRow(body, 1, 0)[1] as TableBlock).rows.length).toBe(2);
const span: TableBlock = { type: "table", rows: [[{ text: "a", rowSpan: 2 }, { text: "b" }], [{ text: "c" }]] };
expect(canEditRow(span, 0)).toBe(false); expect(canEditRow(span, 1)).toBe(false);
expect(deleteRow([{ type: "table", rows: [[{ text: "x" }]] }], 0, 0)).toEqual([]);
```

- [ ] **Step 2:** 실패 확인. **Step 3:** 구현. **Step 4:** PASS 확인.
- [ ] **Step 5: Commit** `feat(core): sengpt prompt, clipboard formats and draft editing`

---

### Task 8: 선생님용 저장소

**Files:**
- Create: `src/core/usage.ts`, `src/storage/teacherDb.ts`, `src/storage/teacherDb.test.ts`

**Interfaces:**
- Consumes: Task 2의 타입.
- Produces:

```ts
// usage.ts
export type UsageEvent =
  | { type: "search"; at: string; mode: "semantic" | "keyword"; resultCount: number; topLevel: "high" | "medium" | "none" }
  | { type: "draft"; at: string; docId: string; typeId: string; missing: number; leftover: number; autoApplied: number; autoDiscarded: number }
  | { type: "copy"; at: string; kind: "body" | "prompt"; missing: number; leftover: number; elapsedMs: number | null }
  | { type: "feedback"; at: string; docId: string; helpful: boolean };
// 기본 서식으로 만든 초안의 docId는 `template:${typeId}`. 3부 이전에는 autoApplied와 autoDiscarded가 항상 0

// teacherDb.ts — DB 이름 "gian-helper", 버전 1, 저장소 meta / docTypes / documents / settings / usage
export interface Meta { dataVersion: string; school: string; createdAt: string; embedding: EmbeddingInfo; docCount: number; loadedAt: string }
export interface LoadedData { meta: Meta; docTypes: DocType[]; documents: GianDocument[] }
export function replaceData(data: DataFile): Promise<void>;   // 하나의 트랜잭션. usage와 settings는 건드리지 않음
export function loadData(): Promise<LoadedData | null>;
export function appendUsage(e: UsageEvent): Promise<void>;
export function exportUsage(): Promise<UsageEvent[]>;
export function getSetting<T>(key: string): Promise<T | undefined>;
export function setSetting<T>(key: string, value: T): Promise<void>;
```

- [ ] **Step 1: 실패하는 시험 작성** (`import "fake-indexeddb/auto"`를 사용하고, 시험마다 DB를 삭제한다.)

```ts
expect(await loadData()).toBeNull();
await replaceData(fileA);                       // 문서 2건
await appendUsage({ type: "feedback", at: "2026-11-25T00:00:00Z", docId: "d-0001", helpful: true });
await replaceData(fileB);                       // 문서 1건, dataVersion "2027-03"
const loaded = (await loadData())!;
expect(loaded.documents.map(d => d.id)).toEqual(["x-1"]);      // 이전 문서가 남지 않음
expect(loaded.meta).toMatchObject({ dataVersion: "2027-03", docCount: 1 });
expect(await exportUsage()).toHaveLength(1);                   // 평가 기록은 유지
await setSetting("x", { a: 1 }); expect(await getSetting("x")).toEqual({ a: 1 });
```

- [ ] **Step 2:** 실패 확인. **Step 3:** `idb`로 구현. **Step 4:** PASS 확인.
- [ ] **Step 5: Commit** `feat(storage): teacher IndexedDB store`

---

### Task 9: 임베딩 모델

**Files:**
- Create: `src/ml/embedderCore.ts`, `src/ml/embedder.worker.ts`, `src/ml/embedderClient.ts`, `src/ml/embedderClient.test.ts`

**Interfaces:**
- Consumes: Task 1의 `EMBEDDING`, Task 6의 `queryText`.
- Produces:

```ts
// embedderCore.ts — Node(스크립트)와 Worker가 함께 사용
export interface Embedder { embed(texts: string[]): Promise<Float32Array[]> } // 접두어는 호출하는 쪽이 붙인다
export function createEmbedder(opts?: { onProgress?: (loaded: number, total: number) => void; wasmPaths?: string }): Promise<Embedder>;

// Worker와 주고받는 메시지
export type EmbedRequest = { type: "load" } | { type: "embed"; id: number; texts: string[] };
export type EmbedResponse = { type: "progress"; loaded: number; total: number } | { type: "ready" } | { type: "failed"; message: string }
  | { type: "result"; id: number; vectors: Float32Array[] } | { type: "error"; id: number; message: string };

// embedderClient.ts
export type EmbedderStatus = "idle" | "loading" | "ready" | "failed";
export interface EmbedderState { status: EmbedderStatus; loaded: number; total: number }
export interface EmbedderClient { getState(): EmbedderState; subscribe(fn: (s: EmbedderState) => void): () => void; load(): void; embedQuery(query: string): Promise<Float32Array> }
export function createEmbedderClient(makeWorker?: () => Worker): EmbedderClient; // 기본값은 embedder.worker.ts
```

- `createEmbedder`는 `pipeline("feature-extraction", EMBEDDING.model, { dtype: EMBEDDING.dtype })`를 만들고 `{ pooling: "mean", normalize: true }`로 호출한다. `env.remoteHost`는 `EMBEDDING.remoteHost`로, `env.allowLocalModels`는 `false`로 설정한다. 브라우저에서는 `env.backends.onnx.wasm.wasmPaths`를 `wasmPaths`(Worker가 `new URL("./ort/", …)`로 계산한 자기 주소)로 지정하여 CDN을 사용하지 않게 한다.
- `embedQuery`는 `queryText(query)`를 Worker에 보낸다. 상태가 `ready`가 아니면 `Error("embedder-not-ready")`로 거절한다.
- `load()`는 `idle`이나 `failed` 상태에서만 Worker를 만들고 `{ type: "load" }`를 보낸다(`failed`에서는 재시도가 된다).

- [ ] **Step 1: 실패하는 시험 작성.** 가짜 Worker(`postMessage`를 기록하고 `onmessage`를 직접 호출하는 객체)로 아래를 확인한다.

```ts
const c = createEmbedderClient(() => fake);
expect(c.getState().status).toBe("idle");
await expect(c.embedQuery("x")).rejects.toThrow("embedder-not-ready");
c.load(); expect(c.getState().status).toBe("loading");
fake.emit({ type: "progress", loaded: 10, total: 100 }); expect(c.getState()).toMatchObject({ loaded: 10, total: 100 });
fake.emit({ type: "ready" }); expect(c.getState().status).toBe("ready");
const p = c.embedQuery("해커톤");
expect(fake.sent.at(-1)).toMatchObject({ type: "embed", texts: ["query: 해커톤"] });
fake.emit({ type: "result", id: fake.sent.at(-1).id, vectors: [new Float32Array([1, 0])] });
expect(Array.from(await p)).toEqual([1, 0]);
// failed 뒤에 load()를 다시 부르면 Worker를 새로 만들고 loading이 된다
```

- [ ] **Step 2:** 실패 확인. **Step 3:** 세 파일을 구현한다. **Step 4:** PASS 확인.
- [ ] **Step 5: 실제 모델 확인(Node).** 아래 명령이 `384`와 1에 가까운 값을 출력해야 한다(처음 실행할 때 약 113MB를 내려받는다).

```bash
npx tsx -e "import('./src/ml/embedderCore.ts').then(async m => { const e = await m.createEmbedder(); const [a, b] = await e.embed(['query: 해커톤 운영', 'query: 해커톤 운영']); console.log(a.length, a.reduce((s, x, i) => s + x * b[i], 0).toFixed(3)); })"
```

- [ ] **Step 6: Commit** `feat(ml): embedding model core, worker and client`

---

### Task 10: 가상 기안, 시험 요청, 데이터 파일 생성 스크립트

**Files:**
- Create: `fixtures/authoring/types.ts`, `fixtures/authoring/eventPlans.ts`, `instructorFees.ts`, `resultReports.ts`, `fixtures/authoring/index.ts`, `fixtures/authoring/fixtures.test.ts`, `fixtures/queries.json`, `scripts/build-fixture.ts`, `fixtures/dist/gian-sample-2026-11.json`(생성물, 커밋함)

**Interfaces:**
- Consumes: Task 3의 `buildDocument`, `buildContent`, `hackathon`, Task 2의 `parseDataFile`, `encodeVector`, Task 6의 `passageText`, Task 9의 `createEmbedder`.
- Produces: `fixtures/authoring/index.ts`의 `export const docTypes: DocType[]`, `export const documents: GianDocument[]`(vector는 ""), `export function assembleDataFile(vectors: string[]): DataFile`. `fixtures/queries.json`의 형식은 `{ "query": string, "relevant": string[] }[]`이다.

가상 데이터의 구성은 다음과 같다.

| 항목 | 내용 |
|---|---|
| 학교 | `가상고등학교`, `dataVersion: "2026-11"` |
| 기안 유형 | `event-plan`(운영 계획), `instructor-fee`(강사 수당 지급 품의), `result-report`(결과 보고). 유형마다 기본 서식을 작성한다. 기본 서식의 강조 항목에는 빈 값을 쓰지 않고, `{{subject|○○ 행사}}`, `{{datetime|0000. 0. 0.(요일) 00:00~00:00}}`처럼 자리를 나타내는 값을 적는다. |
| 문서 | 총 36건: 운영 계획 14건(`hackathon` 포함), 강사 수당 12건, 결과 보고 10건. 학년도는 2024와 2025. 부서는 창의융합부, 교과연구부, 진로진학부, 교육과정부, 학생자치부 중에서 사용한다. |
| 표 | 10건 이상의 본문에 표(예산 산출 내역, 일정표, 강사 수당 내역)를 넣고, 그중 3건 이상에 병합된 칸을 넣는다. |
| 가림 표지 | 강사 수당 문서에는 `[[name]]`, `[[account]]`, `[[phone]]`을 넣는다. 실제 인물의 이름과 실제 학교 이름을 쓰지 않는다. |
| 목록만 있는 기안 | 4건은 `body: null`로 작성하고 `docNumber`를 넣는다. |
| 강조 항목 | 본문이 있는 문서에는 `schoolYear`와 `subject` 항목을 포함하고, 유형에 맞는 `datetime`, `count`, `amount`, `text` 항목을 2개 이상 넣는다. |
| 시험 요청 | 35건. 30건에는 `relevant`에 1건 이상의 문서 id를 적고, 제목의 표현을 그대로 쓰지 않고 바꾸어서 쓴다(예: "코딩 대회 진행 계획"). 5건은 가상 데이터와 무관한 요청이며 `relevant`를 `[]`로 둔다(예: "급식실 방역 소독 실시"). |

- [ ] **Step 1: 실패하는 시험 작성** (`fixtures.test.ts`)

```ts
expect(documents).toHaveLength(36);
expect(new Set(documents.map(d => d.id)).size).toBe(36);
expect(documents.filter(d => d.body === null)).toHaveLength(4);
expect(documents.filter(d => d.body?.some(b => b.type === "table")).length).toBeGreaterThanOrEqual(10);
for (const d of documents) expect(validateContent(d, d.id)).toEqual([]);
for (const d of documents.filter(d => d.body)) expect(d.fields.some(f => f.kind === "subject")).toBe(true);
const file = assembleDataFile(documents.map(() => encodeVector(new Float32Array(384))));
expect(parseDataFile(file).ok).toBe(true);
expect(file.school).toBe("가상고등학교");
const ids = new Set(documents.map(d => d.id));
expect(queries).toHaveLength(35);
expect(queries.filter(q => q.relevant.length === 0)).toHaveLength(5);
for (const q of queries) for (const id of q.relevant) expect(ids.has(id)).toBe(true);
```

- [ ] **Step 2:** 실패 확인. **Step 3:** 가상 기안과 시험 요청을 작성한다. **Step 4:** PASS 확인.
- [ ] **Step 5: `scripts/build-fixture.ts` 작성과 실행.** `documents.map(passageText)`를 `createEmbedder().embed`로 계산하고, `assembleDataFile`의 결과를 `fixtures/dist/gian-sample-2026-11.json`에 쓴다. `npm run fixture:build`를 실행한 뒤, 생성된 파일을 `parseDataFile`에 넣어 `ok: true`가 나오는지 스크립트의 마지막에서 확인하고 `36 documents written`을 출력한다.
- [ ] **Step 6: Commit** `feat(fixtures): 36 synthetic documents, test queries and sample data file`

---

### Task 11: 공통 구성 요소, 화면 틀, 설정

**Files:**
- Create: `src/ui/tokens.css`, `src/ui/components/{Button,Tag,SearchField,StepBadge,ResultItem,Highlight,InputField,Card}.tsx`, `src/ui/useHashRoute.ts`, `src/ui/teacher/{TopBar,SetupScreen,SettingsScreen,useDataFile}.tsx`, `src/ui/teacher/shell.test.tsx`
- Modify: `src/App.tsx`, `src/main.tsx`

**Interfaces:**
- Consumes: Task 2의 `parseDataFile`, `formatDataVersion`, `embeddingMatches`, Task 8의 저장소 함수, Task 9의 `EmbedderClient`.
- Produces:

```ts
export function useHashRoute(): "write" | "settings";              // "#/settings"만 settings, 그 밖에는 write
export interface AppData { loaded: LoadedData; vectorsUsable: boolean } // vectorsUsable = embeddingMatches(meta.embedding)
export function useDataFile(): { state: "loading" | "empty" | "ready" | "storage-error"; data: AppData | null; errors: DataFileError[]; importFile(file: File): Promise<void> };
// <App embedder={…}/>는 시험에서 가짜 EmbedderClient를 주입할 수 있어야 한다. state가 "ready"이면 <WriteScreen data embedder/>를 렌더링한다(Task 12에서 구현, 이 Task에서는 자리만 둔다)
// components: 시안의 로컬 컴포넌트와 같은 이름. Highlight는 props { kind: "field" | "missing" | "leftover"; children }
```

- [ ] **Step 1: 시안 확인.** `figma:figma-design-to-code` 스킬을 불러온 뒤, Figma 파일 `UHDM6bKY9XY28bCPIm5ECn`의 node `3:323`(로컬 컴포넌트)과 `3:333`(기안 작성 화면)의 디자인 정보를 조회한다. 색, 글자 크기, 간격, 모서리 값을 `tokens.css`의 CSS 변수로 옮기고, 구성 요소 8개를 CSS Modules로 만든다. 글꼴은 시안의 글꼴을 npm 패키지로 설치하여 빌드에 포함한다. `leftover`의 색은 시안에 없으므로 노란색과 구분되는 주황 계열의 경고 색을 `tokens.css`에 추가한다.
- [ ] **Step 2: 실패하는 시험 작성** (`shell.test.tsx`, jsdom, `fake-indexeddb/auto`)

```tsx
// 저장된 데이터가 없으면 설정 화면
render(<App embedder={fakeEmbedder} />);
expect(await screen.findByRole("button", { name: "데이터 파일 선택" })).toBeInTheDocument();
// 유효한 파일을 선택하면 상단 바에 버전과 건수, 학교 이름을 표시하고 임베딩 모델의 내려받기를 시작
await user.upload(fileInput, jsonFile(sampleFile));
expect(await screen.findByText("2026년 11월 버전 · 기안 36건")).toBeInTheDocument();
expect(screen.getByText("가상고등학교")).toBeInTheDocument();
expect(fakeEmbedder.load).toHaveBeenCalled();
// 깨진 파일을 선택하면 기존 데이터를 유지하고 이유를 표시
await user.upload(replaceInput, new File(["{ 깨진"], "x.json"));
expect(await screen.findByRole("alert")).toHaveTextContent("데이터 파일을 읽을 수 없습니다");
expect(screen.getByText("2026년 11월 버전 · 기안 36건")).toBeInTheDocument();
// formatVersion 2 → "웹페이지를 새로 고친 뒤 다시 시도해 주세요"
// embedding.model이 다른 파일 → "데이터 파일을 새 버전으로 교체해 주세요" 안내, fakeEmbedder.load는 호출하지 않음
// indexedDB.open이 실패하도록 바꾸면 → "이 브라우저에서는 데이터를 저장할 수 없습니다. 일반 창에서 다시 열어 주세요."
// "#/settings"에서 [사용 기록 내보내기]를 누르면 exportUsage()의 결과가 JSON 파일로 내려받아짐(URL.createObjectURL 호출 확인)
```

- [ ] **Step 3:** 실패 확인.
- [ ] **Step 4: 구현.** `SetupScreen`은 [데이터 파일 선택]과 진행 안내를, `TopBar`는 서비스 이름 "기안 작성 도우미", 학교 이름, 버전 표지, [데이터 파일 교체], 설정으로 가는 링크를 표시한다. `SettingsScreen`은 데이터 파일의 정보, 의미 검색 모델의 상태(내려받는 중 n%, 준비됨, 실패 시 [다시 시도]), [사용 기록 내보내기]를 표시한다. 파일을 읽지 못한 경우(`JSON.parse` 실패)의 문구는 "데이터 파일을 읽을 수 없습니다. 교내 공유 드라이브에서 받은 파일인지 확인해 주세요."이고, `parseDataFile`이 실패하면 `errors`의 `message`를 목록으로 표시한다. `main.tsx`는 `createEmbedderClient()`를 한 번 만들어서 `App`에 전달한다.
- [ ] **Step 5:** PASS 확인. `npm run dev`로 화면을 열어 `fixtures/dist/gian-sample-2026-11.json`을 불러오고, 시안과 상단 바의 모양을 비교한다.
- [ ] **Step 6: Commit** `feat(ui): components, app shell, setup and settings`

---

### Task 12: 작성 화면 1~4단계

**Files:**
- Create: `src/ui/teacher/{useWriteSession.ts,WriteScreen,RequestCard,ResultList,SourceView,BlockView,ChangeInputs,TypePicker}.tsx`, `src/ui/teacher/writeSearch.test.tsx`

**Interfaces:**
- Consumes: Task 4의 `initialValues`, `schoolYearOf`, Task 5의 `toSegments`, Task 6의 `buildIndex`, `rankDocuments`, Task 8의 `appendUsage`, Task 9의 `EmbedderClient`, Task 11의 `AppData`와 구성 요소.
- Produces:

```ts
// useWriteSession.ts
export type Selected = { kind: "doc"; doc: GianDocument } | { kind: "template"; type: DocType } | null;
export interface WriteSession {
  query: string; outcome: SearchOutcome | null; searchedAt: number | null; selected: Selected;
  values: Record<string, string>; subjectConfirmed: boolean; schoolYear: number;
  setQuery(q: string): void; search(): Promise<void>; select(docId: string): void; selectTemplate(typeId: string): void;
  setValue(key: string, value: string): void; confirmSubject(): void; setSchoolYear(y: number): void;
}
export function useWriteSession(data: AppData, embedder: EmbedderClient, now?: () => Date): WriteSession;
// BlockView: props { body: Block[]; rangesFor(ref: UnitRef): Range[] } — 문단과 표를 읽기 전용으로 표시(Task 13에서도 사용)
```

동작은 설계 문서 7.2절과 7.3절을 따르며, 세부는 다음과 같이 정한다.

- `search()`는 임베딩 모델이 `ready`이고 `data.vectorsUsable`이면 `embedQuery`의 결과를, 그렇지 않으면 `null`을 `queryVector`로 사용한다. `embedQuery`가 거절되면 `null`로 계속 진행한다. 검색이 끝나면 `{ type: "search", … }` 사용 기록을 남기고, 첫 번째 결과를 자동으로 선택한다.
- 문서나 서식을 선택하면 `values`를 `initialValues(fields)`로, `subjectConfirmed`를 `false`로, `schoolYear`를 `schoolYearOf(now())`로 초기화한다. `setValue`로 `subject` 항목의 값을 고치면 `subjectConfirmed`는 `true`가 된다.
- 정규화한 요청이 비어 있으면 [검색] 버튼을 비활성화한다.
- `mode`가 `"keyword"`이면 검색 영역에 "키워드 검색 사용 중"을 표시한다. 임베딩 모델을 내려받는 중이면 "의미 검색 준비 중 (n%)"를 함께 표시한다.
- `noMatch`이면 "유사한 기안을 찾지 못했습니다"와 기안 유형 버튼을 표시하고, 유형을 고르면 그 유형의 기본 서식이 3번 영역에 표시된다.
- `body`가 `null`인 문서를 선택하면 3번 영역에 문서번호와 "K-에듀파인에서 원문을 열어 주세요"를 표시하고, 4번 영역의 입력란과 [초안 만들기]를 비활성화한다.
- 입력란은 `subject` 항목을 가장 앞에 두고, 값이 `original`과 같고 확정되지 않은 동안 "과거 기안과 같음"과 [그대로 사용]을 표시한다. 그 밖의 입력란의 안내 문구는 "비워 두면 [확인 필요]로 표시됩니다"이다. 학년도는 "2026학년도 자동 적용"으로 표시하고, 누르면 숫자를 고칠 수 있다.
- 카드의 제목은 "어떤 기안을 작성하시나요?", "유사한 과거 기안", "선택한 기안 원문", "이번에 바뀌는 내용"이고, 요청 입력란 아래의 예시는 "예: 강사 수당 지급 품의, 진로 특강 결과 보고", 원문 아래의 안내는 "노란색으로 표시된 부분은 이번 기안에서 수정이 필요한 항목입니다."이다. 결과 항목에는 제목, `학년도 · 유형 이름 · 부서`, "유사도 높음" 또는 "유사도 보통"을 표시한다.

- [ ] **Step 1: 실패하는 시험 작성** (`writeSearch.test.tsx`. 가상 데이터 파일과 `status: "failed"`인 가짜 임베딩 클라이언트를 사용하므로 키워드 검색으로 동작한다.)

```tsx
renderWrite();                                   // <WriteScreen data={sample} embedder={failedEmbedder} now={() => new Date(2026, 10, 25)} />
expect(screen.getByRole("button", { name: "검색" })).toBeDisabled();
await user.type(searchBox, "AI 해커톤 운영 계획{Enter}");
const items = await screen.findAllByTestId("result-item");
expect(items.length).toBeGreaterThanOrEqual(3); expect(items.length).toBeLessThanOrEqual(5);
expect(items[0]).toHaveTextContent("2025학년도 2학기 AI 해커톤 운영 계획");
expect(items[0]).toHaveAttribute("aria-selected", "true");
expect(screen.getByText("키워드 검색 사용 중")).toBeInTheDocument();
// 원문: 강조 항목이 Highlight로 표시되고 표가 <table>로 표시됨
expect(within(sourceCard).getAllByTestId("highlight-field").length).toBeGreaterThanOrEqual(7);
expect(within(sourceCard).getByRole("table")).toBeInTheDocument();
// 입력란: 행사명이 첫 번째이고 과거 값이 채워져 있음
const inputs = within(changeCard).getAllByRole("textbox");
expect(inputs[0]).toHaveAccessibleName("행사명"); expect(inputs[0]).toHaveValue("AI 해커톤");
expect(within(changeCard).getByText("과거 기안과 같음")).toBeInTheDocument();
expect(within(changeCard).getByText("2026학년도 자동 적용")).toBeInTheDocument();
await user.click(within(changeCard).getByRole("button", { name: "그대로 사용" }));
expect(within(changeCard).queryByText("과거 기안과 같음")).not.toBeInTheDocument();
// 찾지 못함 → 유형 선택 → 기본 서식
await search("급식실 방역 소독");
expect(await screen.findByText("유사한 기안을 찾지 못했습니다")).toBeInTheDocument();
await user.click(screen.getByRole("button", { name: "운영 계획" }));
expect(within(sourceCard).getAllByTestId("highlight-field").length).toBeGreaterThan(0);
// 목록만 있는 기안을 선택 → 안내 표시, [초안 만들기] 비활성
// 검색할 때마다 appendUsage가 { type: "search", mode: "keyword" }로 호출됨
```

- [ ] **Step 2:** 실패 확인. **Step 3:** 구현. **Step 4:** PASS 확인.
- [ ] **Step 5: Commit** `feat(ui): write screen search, source view and change inputs`

---

### Task 13: 작성 화면 5단계 (초안, 편집, 복사, 평가)

**Files:**
- Create: `src/ui/teacher/{DraftCard,DraftEditor}.tsx`, `src/ui/teacher/writeDraft.test.tsx`
- Modify: `src/ui/teacher/useWriteSession.ts`, `src/ui/teacher/WriteScreen.tsx`

**Interfaces:**
- Consumes: Task 4의 `substitute`, Task 5의 `review`, `summarize`, `toSegments`, Task 7의 모든 함수, Task 8의 `appendUsage`, Task 12의 `WriteSession`과 `BlockView`.
- Produces: `WriteSession`에 아래 항목을 추가한다.

```ts
draft: Draft | null; result: SubstituteResult | null; findings: Finding[]; notice: string | null;
makeDraft(): void; editDraft(next: Draft): void; copyBody(): Promise<void>; copyPrompt(): Promise<void>; sendFeedback(helpful: boolean): void;
```

- `makeDraft()`는 `substitute`와 `review`를 실행하고 `{ type: "draft", … }` 기록을 남긴다. 입력란을 고친 뒤에 다시 누르면 초안을 새로 만든다(직접 고친 내용은 사라진다).
- `editDraft`는 초안을 바꾸고 `review(next, result.leftovers)`를 다시 계산한다.
- `DraftEditor`는 글자 단위마다 강조가 적용된 읽기 화면을 표시하고, 누르면 같은 자리에서 `<textarea>`로 바뀌며, 포커스를 잃으면 값을 반영한다. 제목은 `setUnitText`로, 문단은 `replaceParagraph`로, 칸은 `setCellText`로 반영한다. 표의 줄마다 [줄 추가]와 [줄 삭제]를 두고, `canEditRow`가 `false`이면 비활성화한다.
- 초안 영역의 표지는 "치환 초안"이고, 그 옆에 `미입력 n곳 · 과거 값 n곳`을 표시한다.
- `copyBody()`는 `navigator.clipboard.write`로 `text/html`(`bodyToHtml`)과 `text/plain`(`bodyToPlain`)을 함께 기록한다. 남은 항목이 있으면 `notice`를 "확인이 필요한 부분이 n곳 남아 있습니다"(n = 미입력 + 과거 값)로, 없으면 "본문을 복사했습니다"로 설정한다. `copyPrompt()`는 `writeText(buildSenGptPrompt(…))`를 호출하고 `notice`를 "프롬프트를 복사했습니다. senGPT에 붙여 넣어 주세요."로 설정한다. 요청 문장은 `query`를 사용한다. `SENGPT_URL`이 비어 있지 않으면 안내 옆에 그 주소를 새 탭으로 여는 [senGPT 열기] 링크를 표시한다.
- 클립보드 쓰기가 거절되면 `notice`는 "복사하지 못했습니다. 초안을 직접 선택하여 복사해 주세요."이다.
- 복사할 때 `{ type: "copy", elapsedMs }` 기록을 남기며, `elapsedMs`는 `searchedAt`부터의 경과 시간이다. 평가는 "이 초안이 도움이 되었나요?" 옆의 [도움이 됨]과 [아쉬움]이고, 누르면 기록을 남기고 "의견을 기록했습니다"를 표시한다.

- [ ] **Step 1: 실패하는 시험 작성** (`writeDraft.test.tsx`. `navigator.clipboard`와 `ClipboardItem`은 시험에서 가짜로 대체한다.)

```tsx
await searchAndSelectHackathon();
await fill("일시", "2026. 12. 11.(금) 13:00~17:00"); await fill("대상", "1~2학년 희망 학생 48명");
await user.click(screen.getByRole("button", { name: "초안 만들기" }));
expect(within(draftCard).getByText("치환 초안")).toBeInTheDocument();
expect(within(draftCard).getByText("미입력 3곳 · 과거 값 2곳")).toBeInTheDocument();      // 행사명을 확정하지 않음
expect(within(draftCard).getByText(/가\. 일시: 2026\. 12\. 11\.\(금\) 13:00~17:00/)).toBeInTheDocument();
expect(within(draftCard).getAllByTestId("highlight-missing")).toHaveLength(3);
await user.click(screen.getByRole("button", { name: "그대로 사용" }));
await user.click(screen.getByRole("button", { name: "초안 만들기" }));
expect(within(draftCard).getByText("미입력 3곳 · 과거 값 0곳")).toBeInTheDocument();
// 편집: "라. 소요 예산: [확인 필요]" 문단을 눌러 "라. 소요 예산: 1,500,000원"으로 고치면 미입력 2곳
// 표: 합계 줄의 [줄 삭제]를 누르면 표의 줄이 하나 줄고 미입력 1곳
// 본문 복사
await user.click(screen.getByRole("button", { name: "본문 복사" }));
const item = clipboardWrite.mock.calls[0][0][0];
expect(item.types).toEqual(expect.arrayContaining(["text/html", "text/plain"]));
expect(await screen.findByRole("status")).toHaveTextContent("확인이 필요한 부분이 1곳 남아 있습니다");
expect(appendUsage).toHaveBeenCalledWith(expect.objectContaining({ type: "copy", kind: "body", missing: 1, leftover: 0 }));
// 프롬프트 복사: writeText의 인자에 "작성하려는 기안: AI 해커톤 운영 계획"이 포함됨
// clipboard.write가 거절 → "복사하지 못했습니다. 초안을 직접 선택하여 복사해 주세요."
// [도움이 됨] → appendUsage({ type: "feedback", docId: "d-0001", helpful: true })
// 기록된 모든 사용 기록을 JSON.stringify한 문자열에 "해커톤"이 포함되지 않음(요청 문장과 초안을 저장하지 않음)
```

- [ ] **Step 2:** 실패 확인. **Step 3:** 구현. **Step 4:** PASS 확인.
- [ ] **Step 5:** `npm run dev`로 화면을 열어 시안(`3:333`)의 5번 영역과 배치를 비교하고, Chrome에서 [본문 복사] 뒤에 한글이나 Word에 붙여 넣어 표가 유지되는지 확인한다.
- [ ] **Step 6: Commit** `feat(ui): draft card with editing, copy and feedback`

---

### Task 14: 검색 적중률 평가, 기준값 보정, 전체 점검

**Files:**
- Create: `scripts/eval-search.ts`, `README.md`
- Modify: `src/config.ts`(기준값), `src/core/search/search.test.ts`(기준값 변경에 영향받는 단언이 있으면)

**Interfaces:**
- Consumes: `fixtures/dist/gian-sample-2026-11.json`, `fixtures/queries.json`, Task 6과 Task 9의 함수.

- [ ] **Step 1: `scripts/eval-search.ts` 작성.** 데이터 파일과 시험 요청을 읽고, 요청마다 의미 검색(`queryVector` 사용)과 키워드 검색(`null`)의 결과를 계산하여 아래 형식으로 출력한다. `relevant`가 있는 30건에서는 상위 3건 안에 `relevant`의 문서가 하나라도 있으면 적중이고, `relevant`가 빈 5건에서는 `noMatch`가 `true`이면 정답이다. 적중하지 못한 요청은 요청 문장과 상위 3건의 id를 함께 출력한다.

```
semantic  hit@3: 28/30 (93.3%)   no-match: 5/5
keyword   hit@3: 21/30 (70.0%)   no-match: 4/5
```

- [ ] **Step 2: 실행과 보정.** `npm run eval:search`를 실행한다. `SEARCH.thresholds`와 가중치를 조정하여, 의미 검색에서 `no-match`가 5/5가 되면서 `hit@3`이 가장 높은 값을 선택하고, 키워드 검색도 같은 방식으로 정한다. 조정한 뒤의 출력을 `README.md`에 기록한다. `npm test`가 여전히 PASS인지 확인한다.
- [ ] **Step 3: 빌드 결과 점검.** `npm run build && npx vite preview`로 열어 아래를 확인한다.
  - 가상 데이터 파일을 불러와서 요청 입력부터 [본문 복사]와 평가까지 진행된다.
  - 개발자 도구의 네트워크 기록에서 `huggingface.co`와 그 하위 도메인 이외의 외부 요청이 0건이다(`cdn.jsdelivr.net` 요청이 없어야 한다).
  - 콘솔에 CSP 위반 메시지가 없다. 위반이 있으면 Task 1의 CSP 값에서 모델 저장소가 실제로 사용하는 도메인만 추가한다.
  - 네트워크를 끊고 새로 고쳐도(모델이 캐시되지 않은 상태) 키워드 검색으로 끝까지 진행된다.
  - 새로 고친 뒤에 데이터 파일을 다시 선택하지 않아도 작성 화면이 바로 나타난다.
- [ ] **Step 4: `README.md` 작성.** 실행 방법(`npm run dev`, `npm test`, `npm run fixture:build`, `npm run eval:search`), 가상 데이터 파일의 위치, 검색 적중률의 측정 결과, 이 저장소의 데이터가 모두 가상이라는 점을 적는다.
- [ ] **Step 5: Commit** `feat: search evaluation script and calibrated thresholds`

---

## 이 계획이 다루지 않는 범위

- 변환·검수 화면(`#/admin`), 기존 데이터 파일 불러오기, `.hwpx` 추출, 개인정보와 강조 항목의 자동 탐지: 2부
- 브라우저 모델의 자동 교체, PC 사양 검사, 모델을 내려받을지 묻는 단계, "이 PC에서 자동 생성" 표지, 품질 측정 화면(`#/eval`): 3부
- 정적 호스팅 배포와 학교 PC에서의 표 붙여넣기 확인: 사용자의 지시를 받아서 진행
