# 기안 작성 도우미 2부: 변환·검수 화면 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 관리자가 `#/admin`에서 문서등록대장 CSV를 불러와 기안을 고르고, 본문을 입력하여 개인정보를 가리고 강조 항목을 지정한 뒤 내보낸 데이터 파일이 1부의 선생님용 화면에서 그대로 동작하게 만든다.

**Architecture:** 1부와 같은 계층을 따른다. CSV 해석, 묶음과 처음 선택, 자동 탐지, 작업 문서의 편집, 가리기와 위치 재계산, 데이터 파일 조립은 `src/core/`의 순수 함수로 만들고, K-에듀파인의 「PC에 저장」이 만드는 본문 파일(`.odt`)을 읽는 코드(`fflate`로 풀고 `DOMParser`로 해석)는 `src/input/`에 둔다. 작업 내용은 선생님용 저장소와 이름이 다른 IndexedDB(`gian-helper-admin`)에 보관하고, 화면(`src/ui/admin/`)은 하나의 저장소 훅을 통해 이 계층들을 조합한다. 벡터는 1부의 임베딩 Worker로 계산한다.

**Tech Stack:** 1부와 같음(Node 23, Vite 8, React 19, TypeScript 7, Vitest 5 + jsdom + Testing Library, zod 4, idb 8 + fake-indexeddb, @huggingface/transformers 4, tsx). 새 의존성은 `.odt`(zip)를 풀고 가상 `.odt`를 만드는 `fflate`(MIT) 하나이다.

**Spec:** `docs/superpowers/specs/2026-11-25-gian-helper-design.md` (이 계획은 14절의 구축 순서 2, 즉 10절의 변환·검수 화면을 다룬다. 6절의 데이터 파일 형식은 1부에서 구현한 `src/core/dataFile.ts`를 그대로 따른다. 브라우저 모델, 사양 검사, `#/eval`은 3부의 범위이다.)

## Global Constraints

- 가려지지 않은 원문, 이름 목록, 기안(접수)자와 결재권자의 이름은 데이터 파일에 넣지 않고 네트워크로 보내지 않는다. 네트워크 요청은 웹페이지 자신과 `https://huggingface.co/`(하위 도메인 포함)에만 허용한다(1부의 CSP 그대로).
- 관리자용 저장소는 IndexedDB `gian-helper-admin`이며, 선생님용 저장소 `gian-helper`와 섞지 않는다.
- `src/core/`는 DOM, 네트워크, IndexedDB를 사용하지 않는다. `TextDecoder`는 표준 전역 객체이므로 사용할 수 있다. `.odt`를 읽는 코드는 `src/input/`에 둔다.
- 위치(`start`, `end`)는 UTF-16 코드 단위이며 `end`는 포함하지 않는다. 하나의 위치는 글자 단위(제목, 문단 하나, 표의 칸 하나) 하나를 넘지 않는다. 검수하는 동안의 위치는 원문 기준이고, 내보낼 때 가려진 뒤의 글자를 기준으로 다시 계산한다.
- 문서등록대장의 어떤 행도 선별 규칙으로 목록에서 빼지 않는다. 접수 문서, 민감한 업무 영역, 반복 회계 문서는 처음에 선택하지 않고 표지만 붙인다. 공개구분은 선택에 영향을 주지 않는다. 문서번호·제목·등록일자가 비었거나 읽을 수 없는 행만 형식 오류로 알리고 건너뛴다.
- 학교 이름은 코드에 넣지 않는다. 가상 데이터의 학교 이름은 `가상고등학교`이다.
- 화면 이동은 해시 경로(`#/admin`, `#/admin/doc/<id>`, `#/admin/types`, `#/admin/types/<id>`, `#/admin/export`, `#/admin/settings`)만 사용한다.
- 원문(본문) 입력은 K-에듀파인의 「PC에 저장」이 만드는 본문 파일 `.odt`만 지원한다(2026-11-30 사용자 결정, 설계 문서 10.2절). 같은 저장으로 함께 생기는 `.hox`, `.pdf`, `.ozd`와 붙여 넣기, `.txt`, `.hwp`, `.hwpx`는 지원하지 않는다. `.odt`에서는 `본문` 책갈피 사이만 읽으며, 그 밖의 결재란·주소·전화번호는 작업 저장소에 넣지 않는다.
- 실제 기안 파일(`~/Downloads`의 견본 포함)은 저장소에 복사하지 않는다. 시험은 견본의 구조를 본뜬 가상 `.odt`로 한다.
- 화면의 문구는 이 계획과 설계 문서에 적힌 한국어 문구를 글자 그대로 사용한다.
- 저장소에는 가상 자료만 넣는다. 실제 문서등록대장과 기안은 커밋하지 않는다.
- 커밋 제목은 `type(scope): 한국어 설명` 형식으로 쓰고, 커밋 메시지에 작성 도구를 밝히는 줄(Co-Authored-By 등)을 넣지 않는다.
- README와 `docs/`에 흐름을 설명할 때에는 ` ```mermaid ` 도식을 함께 넣고, 커밋하기 전에 도식이 오류 없이 그려지는지 확인한다(CLAUDE.md).

## Review Focus

설계 문서가 암시하지만 놓치기 쉬운 입력과 상황이다. 각 항목의 시험은 괄호 안의 Task에 포함되어 있다.

1. 같은 문단에서 가림 표지보다 길거나 짧은 개인정보(예: 13자 전화번호 → 6자 `[전화번호]`)를 가리면, 그 뒤에 있는 강조 항목의 위치가 정확히 그만큼 당겨져야 한다. 앞에 이모지처럼 UTF-16 두 단위를 차지하는 글자가 있어도 같다. (Task 7)
2. CP949로 저장된 CSV, UTF-8 표지(BOM)가 있는 CSV, 큰따옴표 안의 쉼표(`"6호, 7호"`)와 줄바꿈, `\r\n` 줄 끝, 파일 끝의 빈 줄이 모두 올바른 행으로 읽혀야 한다. (Task 2)
3. `.odt`의 들여쓰기는 `<text:s text:c="n"/>` 공백 요소로만 기록되므로 글자로 되살아나야 하고, 본문 책갈피 밖의 결재란 이름과 전화번호는 한 글자도 들어오지 않아야 하며, 병합된 칸의 `covered-table-cell`은 칸으로 세지 않아야 한다. 「PC에 저장」의 네 파일을 한꺼번에 골라도 `.odt`만 쓰고 나머지는 건너뛰어야 한다. (Task 4, Task 10)
4. 같은 CSV를 두 번 불러오거나 기간이 겹치는 파일을 불러와도 행이 중복되지 않고, 관리자가 바꾼 선택 상태가 유지되어야 한다. 기안을 삭제한 뒤에 새로 추가한 기안도 이전에 쓰인 `id`를 다시 받지 않아야 한다. (Task 2, Task 8)
5. 지정한 항목이 있는 문서에 본문을 다시 넣으면 확인을 받은 뒤 본문의 항목을 지우고, 불러온 데이터 파일의 문서는 본문과 가린 부분을 고칠 수 없어야 한다. (Task 6, Task 12)

## 설계 문서 밖에서 정한 사항

설계 문서가 값이나 방식을 정하지 않아 이 계획에서 정한 사항이다. 사용자가 바꾸라고 하면 "바꾸는 곳"만 고치면 된다.

| 영역 | 정한 내용 | 이유 | 바꾸는 곳 |
|---|---|---|---|
| 처음 선택 | 민감 단어 기본값은 `학교폭력`, `생활지도`, `상담`, `인사`, `징계`, `민원` | 기획서 5장의 "민감한 업무 영역"을 그대로 옮겼다 | `ADMIN.sensitiveWords`, 작업 설정 화면 |
| 처음 선택 | 앞 공백을 뗀 제목이 `(` 또는 `（`로 시작하면 모두 반복 회계 문서로 봄. 표지 목록은 두지 않음(2026-11-30 사용자 결정) | 표본에서 괄호로 시작하는 제목이 반복 회계 문서였다. `[교육청]`처럼 대괄호로 시작하는 제목은 해당하지 않는다 | `rowFlags` |
| 처음 선택 | 묶음마다 최근 2건(2026-11-30 사용자 결정) | 기획서의 "최근 1~2건"을 자동으로 적용하려면 숫자 하나가 필요하다. 해마다 열리는 행사는 두 해의 기안을 비교할 수 있게 한다 | `ADMIN.picksPerGroup` |
| 처음 선택 | 제목에서 숫자와 그 뒤의 `학년도`·`년`·`학기`·`월`·`일`·`차`·`회`·`기`를 지우고, 남은 글자가 같으면 한 묶음 | "비슷한 제목"을 판정하는 가장 단순한 규칙이며, 1~2학기와 회차만 다른 기안을 같은 행사로 묶는다 | `groupKey` |
| 처음 선택 | 새로 불러온 행에만 처음 선택을 적용하고, 이미 있던 행의 선택은 유지 | 관리자가 고친 선택을 다음 파일이 덮어쓰지 않게 한다. 다시 적용하는 버튼을 따로 둔다 | `importRegister`, `reapplySelection` |
| 목록 | 문서번호·제목·등록일자가 비었거나 날짜를 읽을 수 없는 행은 오류로 알리고 건너뜀 | 선별 규칙이 아니라 형식 오류이다. 문서번호가 없으면 중복을 가릴 수 없다 | `readRegister` |
| 목록 | 함께 고른 CSV 파일들의 열 이름이 다르면 거절 | 열 대응을 파일마다 받는 화면을 두지 않기 위해서이다. 하나씩 불러오면 된다 | `importRegister` |
| 목록 | 한 쪽에 100행 | 표본 2,461건을 한 번에 그리면 교무실 PC에서 느릴 수 있다 | `ADMIN.pageSize` |
| 목록 | 학교 이름의 기본값은 문서번호의 마지막 `-` 앞부분 중 가장 많은 값 | 실제 문서번호가 `서라벌고등학교-19748` 형식이다. 작업 설정에서 고칠 수 있다 | `defaultSchool` |
| 목록 | 문서등록대장 없이도 `기안 직접 추가`(제목과 등록일자)로 작업 문서를 만들 수 있음 | 설계 문서가 목록 불러오기를 선택 단계로 두었다 | `addManualDoc` |
| 본문 | 제목은 `.odt`에서 읽지 않고 목록의 제목을 쓰며, 검수 화면에서 고치지 않음 | 문서등록대장의 제목이 결재된 제목이다. `.odt`의 `결재제목` 칸은 같은 값이므로 쓰지 않는다 | `BodyInput`, `WorkDoc` |
| 본문 | `.odt`에서 `본문` 책갈피(`¡`로 나눈 둘째 부분이 `본문`인 `bookmark-start`와 `bookmark-end`) 사이의 문단과 표만 읽음 | 견본에서 결재 양식의 각 칸이 이름 붙은 책갈피로 표시되어 있었다. 결재란의 실명, 주소, 전화번호가 저절로 빠진다 | `src/input/odt.ts` |
| 본문 | 여러 `.odt`를 한꺼번에 올리면 `.odt` 안의 `문서번호` 칸(없으면 파일 이름의 `(문서번호 (본문))`)으로 작업 문서를 찾아 넣음 | 관리자가 수십 건을 하나씩 여는 수고를 줄인다. 「PC에 저장」의 파일 이름이 `(가상고등학교-10001 (본문)) 제목.odt` 형식이다 | `importBodies` |
| 본문 | 한꺼번에 올릴 때 목록에 없는 기안, 이미 본문이 있는 기안, 불러온 기안의 파일은 건너뛰고 파일 이름과 이유를 알림 | 목록에 없으면 학년도를 정할 날짜가 없다(견본의 `시행일자` 칸은 비어 있었다). 이미 지정한 항목을 말없이 지우지 않는다 | `importBodies` |
| 본문 | 검수 화면에서 파일의 문서번호가 기안의 문서번호와 다르면 확인을 받음. 기안에 문서번호가 없으면 비교하지 않음 | 다른 기안의 본문을 잘못 넣는 실수를 막는다 | `BodyInput` |
| 본문 | `.odt`의 표에서 `table-header-rows` 안의 줄은 머리글 칸으로 봄 | ODF가 머리글 줄을 표시하는 표준 방법이다. 본문 표의 실제 기록 방식은 표가 있는 견본으로 확인한다 | `src/input/odt.ts` |
| 본문 | 표를 글자 줄로 바꿀 때 칸의 글자를 공백 하나로 이음 | 1부의 검색용 글자(`flattenBody`)와 같은 규칙이다 | `tableToLines` |
| 본문 | 본문을 다시 넣으면 확인을 받은 뒤 본문에 지정한 항목을 모두 지우고, 제목의 항목은 남김 | 새 본문에서는 이전 위치가 맞지 않는다. 제목은 바뀌지 않는다 | `setBody` |
| 탐지 | 이름 문맥은 `강사:`, `담당 교사:`처럼 콜론이 있을 때와 `예금주 ○○○`만 인정 | 콜론 없이 잡으면 `강사 수당` 같은 흔한 표현이 이름 후보가 된다 | `detectPii` 7번 규칙 |
| 탐지 | `가. 일시: …`처럼 이름과 값으로 된 줄은 값 전체를 후보 하나로 만들고, 값이 날짜·금액·인원 하나와 정확히 같으면 그 종류로 표시 | 선생님은 "대상"처럼 줄 단위로 값을 바꾸는 경우가 많다 | `detectFields` |
| 탐지 | 강조 항목 후보가 개인정보 후보와 겹치면 강조 항목 후보를 숨김 | 개인정보를 먼저 가려야 한다 | `candidates` |
| 검수 | 같은 종류이고 같은 글자인 강조 항목은 하나의 항목으로 합침 | 예산이 본문과 표에 함께 나오면 입력란이 하나여야 한다(1부의 가상 기안과 같은 구조) | `addField` |
| 검수 | 주제 항목은 기안마다 하나 | 선생님 화면(`ChangeInputs`)이 첫 주제 항목만 사용한다 | `addField` |
| 검수 | 항목 key는 `schoolYear`, `subject`, 그 밖에는 `${kind}-${n}` | key는 문서 안에서만 서로 달라야 한다 | `addField` |
| 검수 | 어떤 편집이든 하면 검수 완료가 풀림 | 검수한 뒤 바뀐 내용이 확인 없이 내보내지지 않게 한다 | `saveDoc` |
| 불러온 파일 | 가려진 뒤의 본문을 원문처럼 다루고, 본문과 가린 부분은 잠그며 강조 항목만 고침. 불러온 문서는 검수 완료 상태로 시작하고, 임베딩 정보가 같으면 기존 벡터를 다시 씀 | 설계 문서 10.2절 0단계를 같은 편집 로직으로 처리하는 방법이다 | `importDataFile`, `exportDocument` |
| 불러온 파일 | 기본 서식은 확인을 받은 뒤 파일의 것으로 바꿈 | 두 파일의 유형을 합치면 같은 이름의 유형이 둘이 될 수 있다 | `importDataFile` |
| 내보내기 | 새 기안의 id는 `d-0001` 형식이고, 지금까지 쓴 가장 큰 번호를 저장해 두어 지운 기안의 id도 다시 쓰지 않음 | 사용 기록이 문서 id를 참조한다(설계 문서 10.2절) | `allocateDocIds` |
| 내보내기 | 개인정보 재검사는 검수 때 `무시`한 후보도 다시 보여 주고, `개인정보 아님`으로 확인한 후보만 뺌 | 설계 문서가 내보내기 직전의 건별 확인을 요구한다 | `recheckPii` |
| 내보내기 | 파일 이름은 `gian-data-${dataVersion}.json` | 공유 드라이브에서 버전을 구분하기 쉽다 | `ExportScreen` |
| 기본 서식 | 서식은 검수한 기안에서 가져오며, 강조 위치의 글자를 종류별 자리 표시 값(`0000`, `○○ 행사` 등)으로 바꾸고, 서식 화면에서만 문단 글자를 고칠 수 있음(2026-11-30 사용자 결정) | 원문을 `.odt`로만 받기로 하면서 빈 서식을 입력할 방법이 없어졌다. 「PC에 저장」은 결재된 기안만 저장한다 | `templateFromDocument`, `TemplateEditor` |
| 기본 서식 | 유형 id는 `type-01`부터 차례로 발급하고, 기안이 쓰는 유형은 지우지 못함 | 한글 이름으로는 id를 만들 수 없고, 지우면 데이터 파일 검증이 실패한다 | `TypesScreen` |
| 의존성 | `fflate`(MIT) 하나만 추가 | zip을 직접 구현하지 않기 위해서이다. XML은 브라우저의 `DOMParser`로 충분하다 | `package.json` |

## 전체 흐름

```mermaid
flowchart TD
  imp["기존 데이터 파일 불러오기<br/>(선택 단계)"] --> docs
  csv["문서등록대장 CSV 불러오기<br/>(선택 단계)"] --> list["목록 화면 #/admin<br/>처음 선택과 표지"]
  manual["기안 직접 추가"] --> docs
  list -->|"행을 열면 작업 문서를 만듦"| docs["작업 문서<br/>(원문 기준 위치)"]
  odt["본문 파일 .odt 여러 개<br/>(PC에 저장)"] -->|"문서번호로 찾아 본문 넣기"| docs
  docs --> review["검수 화면 #/admin/doc/id<br/>본문 입력, 후보 확정, 유형 지정"]
  review -->|"검수 완료"| exp
  types["기본 서식 화면 #/admin/types"] --> exp
  exp["내보내기 화면 #/admin/export<br/>가리기와 위치 재계산, 개인정보 재검사, 벡터 계산"] --> file["데이터 파일 .json"]
  file --> teacher["선생님용 화면 #/"]
  exp -.->|"삭제 권유"| wipe["작업 내용 모두 삭제"]
```

## File Structure

```
fixtures/lib/markup.ts            (수정) rawContent: 가상의 개인정보를 채운 원문
fixtures/lib/odt.ts               Block[] → 「PC에 저장」의 .odt 구조를 본뜬 가상 .odt 바이트 (가상 자료와 시험용)
fixtures/admin/                   가상 문서등록대장(UTF-8·CP949), 이름 목록, 본문 파일 3건(.odt)
scripts/inspect-odt.ts            실제 .odt의 본문 해석 결과를 화면에만 출력(파일을 저장소에 두지 않고 확인)
scripts/build-admin-fixture.ts    fixtures/admin/ 생성
src/config.ts                     (수정) ADMIN 상수
src/core/units.ts                 (수정) parseUnitKey
src/core/admin/types.ts           문서등록대장 열, 행, 작업 문서, 관리자 설정의 타입
src/core/admin/register.ts        문자 인코딩 판별, CSV 해석, 열 대응, 행 병합, 학년도 추출
src/core/admin/selection.ts       표지, 묶음 키, 처음 선택
src/core/detect/pii.ts            개인정보 후보
src/core/detect/field.ts          강조 항목 후보
src/core/admin/workDoc.ts         후보 정리, 가리기·강조 항목 추가와 삭제, 표 삭제와 글자 줄 변환
src/core/admin/exportDoc.ts       가리기 적용과 위치 재계산, 재검사, id 발급, 데이터 파일 조립
src/input/odt.ts, readBodyFile.ts 본문 파일(.odt) 해석과 파일 이름에서 문서번호 읽기
src/storage/adminDb.ts            관리자용 IndexedDB
src/ml/embedderClient.ts          (수정) embedPassages
src/ui/useHashRoute.ts, App.tsx   (수정) 관리자 경로
src/ui/teacher/FilePickButton.tsx (수정) accept, multiple, 파일 배열
src/ui/admin/                     AdminApp, useAdminStore, AdminNav, ListScreen, ColumnMappingForm,
                                  AdminSettingsScreen, DocReviewScreen, MarkedSourceView, SelectionToolbar,
                                  CandidatePanel, MarkList, BodyInput, TypesScreen, TemplateEditor,
                                  ExportScreen, selectionLoc.ts, download.ts
```

시험 파일은 대상 파일의 옆에 `*.test.ts(x)`로 둔다. DOM이 필요한 시험 파일의 첫 줄에는 `// @vitest-environment jsdom`을 적는다(1부와 같음).

---

### Task 1: 가상 원문 자료

**Files:**
- Modify: `fixtures/lib/markup.ts`, `package.json`(의존성 `fflate`, 스크립트 `fixture:admin`)
- Create: `fixtures/lib/odt.ts`, `scripts/build-admin-fixture.ts`, `fixtures/admin/admin-fixture.test.ts`
- Generate: `fixtures/admin/register-2026-11.utf8.csv`, `fixtures/admin/register-2026-11.csv`(CP949), `fixtures/admin/names.txt`, `fixtures/admin/sources/`의 `.odt` 3건(d-0001, d-0015, d-0027). 파일 이름은 「PC에 저장」과 같은 `(${docNumber} (본문)) ${title}.odt`이다(예: `(가상고등학교-10001 (본문)) 2025학년도 2학기 AI 해커톤 운영 계획.odt`).

**Interfaces:**
- Consumes: 1부의 `AuthoredDoc`, `eventPlans`, `instructorFees`, `resultReports`, `documents`, `MASK_TOKENS`.
- Produces:

```ts
// markup.ts
export const FICTIONAL_PII: Record<MaskCategory, string> = {
  name: "김가상", phone: "010-1234-5678", account: "123-456-789012",
  email: "kim.gasang@example.com", rrn: "000101-3000000", address: "가상특별시 가상구 가상로 12",
};
/** {{key|값}}은 값으로, [[category]]는 FICTIONAL_PII[category]로 바꾼 원문. 위치 정보는 만들지 않는다. */
export function rawContent(a: { title: string; body: AuthoredBlock[] | null }): { title: string; body: Block[] | null };
// odt.ts — mimetype(저장 압축 없이 첫 항목, 값 application/vnd.oasis.opendocument.text)과 content.xml만 담은 zip.
// content.xml은 견본의 배치를 따른다(아래 "가상 .odt의 배치")
export interface OdtSource { title: string; docNumber: string; body: Block[]; footer?: { names: string[]; phone: string } }
export function buildOdt(src: OdtSource): Uint8Array;
```

가상 `.odt`의 배치(2026-11-30에 실제 견본 한 건으로 확인한 구조를 가상의 값으로 재현한다):

- `office:document-content > office:body > office:text` 아래에 차례로 둔다.
- 머리: `text:p` 하나 안의 `draw:frame > draw:text-box > table:table`. 칸에 `가상 표어`, 학교 이름, `수신`/`내부결재`, `제목`/제목을 넣고, 제목 칸 문단 끝에 `<text:bookmark text:name="CellField64¡결재제목¡T"/>`를 둔다.
- 본문: 첫 본문 문단 맨 앞에 `<text:bookmark-start text:name="NormalField2¡본문¡본문을 입력하십시오¡T¡T"/>`, 마지막 본문 문단 끝에 같은 이름의 `bookmark-end`를 둔다. 문단은 `text:p > text:span`이고, 줄 앞 공백은 `<text:s/>`(한 칸)와 `<text:s text:c="n"/>`(n칸)로, 탭은 `<text:tab/>`으로 쓴다. 본문의 표는 최상위 `table:table`로 쓰고, 첫 줄이 머리글이면 `table:table-header-rows`로 감싸며, 병합은 `table:number-columns-spanned`/`table:number-rows-spanned`와 그 자리를 채우는 `table:covered-table-cell`로 쓴다.
- 꼬리: 본문 뒤의 `text:p` 하나 안에 `draw:frame` 표를 두고, `footer.names`(기본 `["박가상", "최가상"]`)를 결재란 칸에, `CellField102¡문서번호¡F` 책갈피가 붙은 칸에 문서번호를, `전화 ${footer.phone}`(기본 `02-0000-0000`)를 넣는다.

가상 문서등록대장의 구성(열 이름은 Task 2의 `REGISTER_COLUMNS` 순서, 47행):

| 행 | 수 | 값 |
|---|---|---|
| 가상 기안 36건 | 36 | 문서번호는 기존 값이 있으면 그대로, 없으면 `가상고등학교-${10000 + 번호}`(d-0001 → `가상고등학교-10001`). 결재유형 `생산`, 등록일자 `${producedOn} 10:00`, 연계유형은 강사 수당 품의 `지출품의`·그 밖 `일반`, 공개구분은 번호 순으로 `부분공개`/`비공개`/`공개` 반복, 공개제한근거는 `공개`가 아니면 `6호`, 기안(접수)자 `이가상`, 결재권자 `박가상`, 수신(발신)자 `내부결재`, 처리상태 `완료`, 게시여부 `미게시`, 공람여부 `미공람`, 최초발송일자 빈칸 |
| 접수 문서 | 4 | 결재유형 `접수`, 제목 예: `[가상교육청] 2025학년도 과학 탐구 대회 개최 안내`, 수신(발신)자 `가상교육청` |
| 민감 업무 | 3 | `2025학년도 학교폭력 예방 교육 계획`, `2025학년도 학생 상담 주간 운영 계획`, `2025학년도 교원 인사 자문위원회 개최 계획` |
| 반복 회계 | 3 | `(자동이체) 2025년 9월 전기요금 납부` 등, 연계유형 `지출결의`. 그중 1행의 공개제한근거는 `6호, 7호` |
| 오래된 기안 | 1 | `2023학년도 코딩 캠프 운영 계획`, 등록일자 `2023-07-03 10:00` |

- [ ] **Step 1: 의존성 추가** `npm install fflate@^0.8.2`
- [ ] **Step 2: 실패하는 시험 작성** (`fixtures/admin/admin-fixture.test.ts`)

```ts
const raw = rawContent(hackathon);                         // fixtures/authoring/reference.ts의 d-0001
expect(raw.body![7]).toEqual({ type: "p", text: "  마. 담당 교사: 김가상" });
const fee = rawContent(instructorFees[0]);                 // d-0015
expect((fee.body![3] as ParagraphBlock).text).toBe("  나. 강사: 김가상 (지역 진로체험지원센터), 연락처 010-1234-5678");
const utf8 = readFileSync("fixtures/admin/register-2026-11.utf8.csv", "utf8");
expect(utf8.split("\n")[0]).toBe(REGISTER_HEADER_LINE);  // 14개 열 이름을 쉼표로 연결한 문자열
expect(utf8.trimEnd().split("\n")).toHaveLength(48);      // 머리글 + 47행
expect(new TextDecoder("euc-kr").decode(readFileSync("fixtures/admin/register-2026-11.csv"))).toBe(utf8);
const odt = unzipSync(readFileSync(sourcePath("가상고등학교-10001")));   // sourcePath: 문서번호로 sources/의 파일 이름을 찾는 시험 도우미
expect(Object.keys(odt)[0]).toBe("mimetype");
const xml = strFromU8(odt["content.xml"]);
expect(xml).toContain("NormalField2¡본문¡"); expect(xml).toContain("CellField102¡문서번호¡F");
expect(xml).toContain("박가상");                                         // 꼬리의 결재란(본문 밖)에만 있는 이름
```

- [ ] **Step 3: 실패 확인** `npx vitest run fixtures/admin` → 파일이 없어서 FAIL
- [ ] **Step 4: 구현.** `rawContent`, `buildOdt`, 스크립트를 작성한다. 스크립트는 UTF-8 CSV를 쓴 뒤 `execFileSync("iconv", ["-f", "UTF-8", "-t", "CP949", utf8Path])`의 출력을 `register-2026-11.csv`로 저장한다(macOS 기본 `iconv`). 칸에 쉼표, 큰따옴표, 줄바꿈이 있으면 큰따옴표로 묶고 `"`는 `""`로 쓴다. 본문 파일 3건은 `rawContent`의 결과를 `buildOdt`로 저장한다. `names.txt`는 `김가상\n이가상\n`이다. `package.json`에 `"fixture:admin": "tsx scripts/build-admin-fixture.ts"`를 추가한다.
- [ ] **Step 5: 생성과 시험** `npm run fixture:admin && npx vitest run fixtures` → PASS
- [ ] **Step 6: Commit** `test(fixture): 변환·검수 화면용 가상 문서등록대장과 원문 추가`

---

### Task 2: 문서등록대장 CSV 해석

**Files:**
- Modify: `src/config.ts`
- Create: `src/core/admin/types.ts`, `src/core/admin/register.ts`, `src/core/admin/register.test.ts`

**Interfaces:**
- Consumes: `schoolYearOf`(1부), Task 1의 가상 CSV.
- Produces:

```ts
// config.ts
export const ADMIN = {
  sensitiveWords: ["학교폭력", "생활지도", "상담", "인사", "징계", "민원"], // 기획서 5장의 민감한 업무 영역
  picksPerGroup: 2,   // 묶음마다 처음 선택하는 최근 기안의 수(기획서의 "최근 1~2건", 2026-11-30 사용자 결정)
  pageSize: 100,      // 목록 화면 한 쪽의 행 수
  embedBatch: 8,
} as const;

// core/admin/types.ts
export const REGISTER_COLUMNS = ["문서번호", "결재유형", "제목", "기안(접수)자", "결재권자", "등록일자", "연계유형",
  "공개구분", "공개제한근거", "수신(발신)자", "처리상태", "게시여부", "공람여부", "최초발송일자"] as const;
export type RegisterColumn = (typeof REGISTER_COLUMNS)[number];
export const REQUIRED_COLUMNS: RegisterColumn[] = ["제목", "문서번호", "등록일자"];
export type ColumnMapping = Partial<Record<RegisterColumn, number>>;   // 열 이름 → 파일 머리글의 순서
export interface RegisterRowData { docNumber: string; title: string; producedOn: string; schoolYear: number; cols: Record<RegisterColumn, string> }
export interface RegisterRow extends RegisterRowData { selected: boolean; order: number }

// core/admin/register.ts
export function decodeText(bytes: Uint8Array): string;   // BOM이면 UTF-8(BOM 제거), UTF-8로 오류 없이 읽히면 UTF-8, 아니면 euc-kr
export function parseCsv(text: string): string[][];       // RFC 4180. 끝의 빈 줄은 무시
export function suggestMapping(header: string[]): ColumnMapping;   // 앞뒤 공백을 뗀 이름이 같으면 대응
export function missingRequired(m: ColumnMapping): RegisterColumn[];
export function readRegister(records: string[][], mapping: ColumnMapping): { rows: RegisterRowData[]; errors: string[] }; // records[0]은 머리글
export function schoolYearFromTitle(title: string, producedOn: string): number;  // /(\d{4})학년도/ 우선, 없으면 등록일자
export function mergeRows(existing: RegisterRow[], incoming: RegisterRowData[]): { rows: RegisterRow[]; added: RegisterRow[]; duplicates: number };
```

- 등록일자는 `^(\d{4})[-./]\s?(\d{1,2})[-./]\s?(\d{1,2})`로 읽어 `YYYY-MM-DD`로 만든다.
- `readRegister`의 오류 문구는 `${n}번째 행: 문서번호가 비어 있습니다.`, `${n}번째 행: 제목이 비어 있습니다.`, `${n}번째 행: 등록일자("${값}")를 날짜로 읽을 수 없습니다.`이다(`n`은 머리글을 뺀 1부터의 번호). 대응되지 않은 열은 빈 문자열로 채운다. 같은 파일 안에서 문서번호가 겹치면 처음 행만 남긴다.
- `mergeRows`는 문서번호가 이미 있는 행을 건너뛰고 기존 행의 `selected`를 바꾸지 않는다. 새 행은 `selected: false`, `order`는 기존 최댓값 다음부터이다.

- [ ] **Step 1: 실패하는 시험 작성**

```ts
expect(parseCsv('a,"b, c","d ""e"""\r\n1,"줄\n바꿈",3\r\n\r\n')).toEqual([["a", "b, c", 'd "e"'], ["1", "줄\n바꿈", "3"]]);
expect(decodeText(new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode("제목")]))).toBe("제목");
const cp949 = new Uint8Array(readFileSync("fixtures/admin/register-2026-11.csv"));
const records = parseCsv(decodeText(cp949));
expect(records[0]).toEqual([...REGISTER_COLUMNS]);
const { rows, errors } = readRegister(records, suggestMapping(records[0]));
expect(errors).toEqual([]); expect(rows).toHaveLength(47);
expect(rows.find((r) => r.docNumber === "가상고등학교-10001")).toMatchObject({ producedOn: "2025-09-01", schoolYear: 2025 });
expect(rows.some((r) => r.cols["공개제한근거"] === "6호, 7호")).toBe(true);
expect(schoolYearFromTitle("(자동이체) 2026년 2월 전기요금", "2026-02-10")).toBe(2025);
expect(missingRequired(suggestMapping(["제목", "번호", "일자"]))).toEqual(["문서번호", "등록일자"]);
expect(readRegister([["제목", "문서번호", "등록일자"], ["가", "", "2025-01-01"], ["나", "N-2", "어제"]], { 제목: 0, 문서번호: 1, 등록일자: 2 }).errors)
  .toEqual(["1번째 행: 문서번호가 비어 있습니다.", '2번째 행: 등록일자("어제")를 날짜로 읽을 수 없습니다.']);
// mergeRows: 같은 파일을 두 번 병합하면 duplicates = 47, added = [], 첫 병합 뒤 selected를 true로 바꾼 행은 그대로 true
```

- [ ] **Step 2:** 실패 확인 `npx vitest run src/core/admin/register.test.ts`. **Step 3:** 구현. **Step 4:** PASS 확인.
- [ ] **Step 5: Commit** `feat(core): 문서등록대장 CSV의 인코딩 판별, 해석, 열 대응, 행 병합`

---

### Task 3: 표지와 처음 선택

**Files:**
- Create: `src/core/admin/selection.ts`, `src/core/admin/selection.test.ts`

**Interfaces:**
- Consumes: Task 2의 `RegisterRow`, `ADMIN`.
- Produces:

```ts
export type RowFlag = "receipt" | "sensitive" | "accounting";
export const FLAG_LABELS: Record<RowFlag, string> = { receipt: "접수", sensitive: "민감 업무", accounting: "반복 회계" };
export interface SelectionRules { sensitiveWords: string[]; picksPerGroup: number }
export function rowFlags(row: RegisterRowData, rules: SelectionRules): RowFlag[];   // 순서: receipt, sensitive, accounting
export function groupKey(title: string): string;
export function initialPicks(rows: RegisterRowData[], rules: SelectionRules): Set<string>;   // 선택할 문서번호
```

- `receipt`는 `cols.결재유형 === "접수"`, `sensitive`는 제목이 민감 단어 중 하나를 포함, `accounting`은 앞 공백을 뗀 제목이 `(`(반각) 또는 `（`(전각)로 시작하는 경우이다.
- `groupKey`는 `/\d+(?:학년도|년도|년|학기|월|일|차|회|기)?/g`를 공백으로 바꾸고, 연속 공백을 하나로 줄인 뒤 양끝을 다듬는다.
- `initialPicks`는 표지가 없는 행만 묶고, 묶음마다 `producedOn`이 늦은 순(같으면 입력 순서가 앞선 행)으로 `picksPerGroup`건을 고른다.

- [ ] **Step 1: 실패하는 시험 작성**

```ts
expect(groupKey("2025학년도 2학기 AI 해커톤 운영 계획")).toBe(groupKey("2024학년도 1학기 AI 해커톤 운영 계획"));
expect(groupKey("제3회 독서 토론 대회")).toBe(groupKey("제4회 독서 토론 대회"));
expect(rowFlags(row({ 결재유형: "접수", 제목: "(자동이체) 학생 상담 비용" }), rules)).toEqual(["receipt", "sensitive", "accounting"]);
expect(rowFlags(row({ 제목: "  （정기）우편요금 납부" }), rules)).toEqual(["accounting"]);
expect(rowFlags(row({ 제목: "[가상교육청] 과학 탐구 대회 안내" }), rules)).toEqual([]);
expect(rowFlags(row({ 제목: "2025학년도 (가칭) 독서 캠프 계획" }), rules)).toEqual([]);   // 괄호가 맨 앞이 아님
// 가상 CSV 47행: 선택 36건, 표지 있는 행 10건(접수 4, 민감 3, 회계 3), 오래된 2023학년도 코딩 캠프 계획은 선택하지 않음
const picks = initialPicks(fixtureRows, rules);
expect(picks.size).toBe(36);
expect(picks.has(docNumberOf("2023학년도 코딩 캠프 운영 계획"))).toBe(false);
expect(fixtureRows.filter((r) => rowFlags(r, rules).length > 0)).toHaveLength(10);
```

- [ ] **Step 2:** 실패 확인. **Step 3:** 구현. **Step 4:** PASS 확인.
- [ ] **Step 5: Commit** `feat(core): 문서등록대장 행의 표지와 묶음별 처음 선택`

---

### Task 4: 본문 파일(.odt) 입력 방식

**Files:**
- Create: `src/input/odt.ts`, `src/input/readBodyFile.ts`, `src/input/odt.test.ts`, `src/input/readBodyFile.test.ts`, `scripts/inspect-odt.ts`

**Interfaces:**
- Consumes: Task 1의 `buildOdt`, `rawContent`와 본문 파일 3건.
- Produces:

```ts
// odt.ts — zip이나 XML을 읽을 수 없으면 Error("odt-unreadable"), 본문 책갈피가 없으면 Error("odt-no-body")
export interface OdtContent { body: Block[]; docNumber: string | null }   // docNumber는 `문서번호` 칸의 글자(없거나 비면 null)
export function odtToContent(bytes: Uint8Array): OdtContent;
export function docNumberFromFileName(name: string): string | null;     // /^\((.+?) \(본문\)\) / 의 첫 묶음
// readBodyFile.ts
export function isBodyFileName(name: string): boolean;                 // 확장자 .odt(대소문자 무시)
export type BodyReadResult = { ok: true; body: Block[]; docNumber: string | null } | { ok: false; message: string };
export function readBodyFile(file: File): Promise<BodyReadResult>;     // docNumber는 칸의 값, 없으면 파일 이름의 값
```

해석 규칙(2026-11-30에 「PC에 저장」 견본 한 건으로 확인한 구조):

| 항목 | 규칙 |
|---|---|
| 파일 | `fflate.unzipSync`로 풀고 `content.xml`을 `DOMParser(..., "application/xml")`로 해석한다. `content.xml`이 없거나 `parsererror`가 생기면 `odt-unreadable` |
| 책갈피 이름 | `text:name`을 `¡`(U+00A1)로 나눈 둘째 부분이 칸 이름이다(`NormalField2¡본문¡…` → `본문`, `CellField102¡문서번호¡F` → `문서번호`). 요소는 `localName`으로 찾는다 |
| 본문 범위 | `office:text`를 문서 순서대로 훑으며 `bookmark-start`(칸 이름 `본문`)에서 시작하고 같은 이름의 `bookmark-end`에서 끝낸다. 시작 책갈피 앞의 글자와 끝 책갈피 뒤의 글자는 같은 문단에 있어도 버린다. 둘 중 하나라도 없으면 `odt-no-body` |
| 문단 | 범위 안의, 표에 속하지 않은 `text:p`와 `text:h`가 문단이다(`text:list` 안의 문단 포함). 글자 노드를 잇고, `text:s`는 `text:c`(없으면 1)만큼의 공백, `text:tab`은 `\t`이며, `text:line-break`에서 문단을 나눈다. `draw:frame`, `office:annotation`, `text:note`, 책갈피 요소의 안은 읽지 않는다 |
| 표 | 범위 안의 최상위 `table:table`이 표 블록이다. 줄은 `table:table-header-rows`, `table:table-rows` 안과 표 바로 아래의 `table:table-row`이며, `table-header-rows` 안의 칸은 `header: true`이다. 칸은 `table:table-cell`만 세고 `table:covered-table-cell`은 건너뛴다. `table:number-columns-spanned`와 `table:number-rows-spanned`가 2 이상이면 병합 정보로 쓴다 |
| 칸의 글자 | 칸 안의 문단을 `\n`으로 잇고, 칸 안의 표는 줄을 `\n`, 칸을 공백으로 이은 글자로 푼다 |
| 문서번호 | 칸 이름이 `문서번호`인 책갈피가 있는 문단의 글자(양끝 공백 제거) |
| 정규화 | `\r\n`과 `\r`은 `\n`으로 바꾸고 `​`와 `﻿`는 지운다. 문단마다 끝 공백을 지우고 비어 있게 된 문단은 버린다. 줄 앞의 들여쓰기는 유지하고 ` `는 공백으로 바꾼다. 칸에는 `header`를 참일 때만, `colSpan`과 `rowSpan`을 2 이상일 때만 키로 쓴다 |

`readBodyFile`의 문구:

| 상황 | 문구 |
|---|---|
| 확장자가 `.odt`가 아님 | `지원하지 않는 파일 형식입니다. K-에듀파인의 'PC에 저장'으로 받은 본문 파일(.odt)을 선택해 주세요.` |
| `odt-unreadable` | `본문 파일(.odt)을 읽을 수 없습니다. 파일이 손상되지 않았는지 확인해 주세요.` |
| `odt-no-body` | `이 파일에서 본문 영역을 찾지 못했습니다. K-에듀파인의 'PC에 저장'으로 받은 본문 파일인지 확인해 주세요.` |
| 본문이 빔 | `파일에서 본문을 찾지 못했습니다.` |

- [ ] **Step 1: 실패하는 시험 작성** (두 파일 모두 jsdom 환경)

```ts
const hack = odtToContent(new Uint8Array(readFileSync(sourcePath("가상고등학교-10001"))));
expect(hack.body).toEqual(rawContent(hackathon).body);                  // 들여쓰기, 표, 병합 칸까지 같음
expect(hack.docNumber).toBe("가상고등학교-10001");
expect(JSON.stringify(hack.body)).not.toMatch(/박가상|최가상|02-0000-0000|가상 표어/);   // 머리와 꼬리는 들어오지 않음
expect(odtToContent(zipContent(handWritten)).body).toEqual([
  p("본문 시작"), p("   가. 일시"), p("나.\t대상"), p("목록 문단"),
  { type: "table", rows: [
    [{ text: "항목", header: true, colSpan: 2 }, { text: "금액", header: true }],
    [{ text: "합계", rowSpan: 2 }, { text: "a\nb" }, { text: "x y" }],
    [{ text: "c" }, { text: "" }],
  ] },
  p("본문 끝"),
]);
expect(() => odtToContent(zipContent("<office:document-content …><office:body><office:text><text:p>글</text:p></office:text></office:body></office:document-content>"))).toThrow("odt-no-body");
expect(() => odtToContent(new Uint8Array([1, 2, 3]))).toThrow("odt-unreadable");
expect(docNumberFromFileName("(가상고등학교-10001 (본문)) 2025학년도 운영 계획.odt")).toBe("가상고등학교-10001");
expect(docNumberFromFileName("(가상고등학교-10001 (정보)) 2025학년도 운영 계획.hox")).toBeNull();
// readBodyFile
expect(await readBodyFile(new File(["x"], "a.hox"))).toEqual({ ok: false, message: "지원하지 않는 파일 형식입니다. K-에듀파인의 'PC에 저장'으로 받은 본문 파일(.odt)을 선택해 주세요." });
expect(await readBodyFile(new File([buildOdt({ title: "t", docNumber: "", body: [] })], "(가상고등학교-9 (본문)) t.ODT")))
  .toEqual({ ok: false, message: "파일에서 본문을 찾지 못했습니다." });
expect(await readBodyFile(new File([buildOdt({ title: "t", docNumber: "", body: [p("가")] })], "(가상고등학교-9 (본문)) t.odt")))
  .toEqual({ ok: true, body: [p("가")], docNumber: "가상고등학교-9" });   // 칸이 비면 파일 이름의 값
```

`handWritten`은 `buildOdt`를 거치지 않고 시험 안에 직접 쓴 `content.xml`이다(네임스페이스 선언 포함). 첫 문단은 `앞글자<text:bookmark-start text:name="NormalField2¡본문¡본문을 입력하십시오¡T¡T"/>본문 시작`이고, 이어서 `<text:s text:c="3"/>가. 일시`, `나.<text:tab/>대상`, `text:list` 안의 `목록 문단`, 표(머리글 줄은 `table-header-rows` 안, `covered-table-cell` 포함, 둘째 칸에 문단 두 개 `a`/`b`, 셋째 칸에 작은 표 `x`|`y`), 그리고 `<draw:frame>` 그림이 섞인 `본문 끝<text:bookmark-end text:name="…"/>뒷글자` 문단이 온다. `zipContent(xml)`은 `mimetype`과 이 `content.xml`을 `fflate.zipSync`로 묶는 도우미이다.

- [ ] **Step 2:** 실패 확인 `npx vitest run src/input`. **Step 3:** 구현. `scripts/inspect-odt.ts`는 `jsdom`의 `DOMParser`를 전역에 두고 인자로 받은 `.odt`를 `odtToContent`로 해석하여 문서번호와 블록을 터미널에만 출력한다(파일을 쓰지 않는다). **Step 4:** PASS 확인.
- [ ] **Step 5: 실제 견본 확인.** `npx tsx scripts/inspect-odt.ts "<사용자의 내려받기 폴더에 있는 견본 .odt>"`를 실행하여, 문서번호가 견본 파일 이름의 문서번호와 같고, 본문이 `1. 관련:`으로 시작해 `끝.`으로 끝나는 11개 문단이며, `가.` 줄은 공백 2칸, `1)` 줄은 공백 4칸으로 시작하고, 결재란의 직위나 이름이 들어 있지 않은지 확인한다. 출력은 저장소나 계획에 붙여 넣지 않는다.
- [ ] **Step 6: 표가 있는 견본 확인.** 사용자가 본문에 표가 있는 기안을 같은 방법으로 저장해 주면 Step 5처럼 확인한다. 표의 기록 방식이 위 규칙과 다르면 `odt.ts`, `buildOdt`, Step 1의 `handWritten`을 함께 고친다. 견본이 없으면 이 Step을 체크하지 않은 채로 두고 완료 보고에 "본문 안의 표는 실제 파일로 확인하지 않음"을 적는다.
- [ ] **Step 7: Commit** `feat(input): K-에듀파인 본문 파일(.odt) 입력 방식`

---

### Task 5: 개인정보와 강조 항목 후보 탐지

**Files:**
- Create: `src/core/detect/pii.ts`, `src/core/detect/field.ts`, `src/core/detect/detect.test.ts`

**Interfaces:**
- Consumes: `listUnits`, `getUnitText`(1부).
- Produces:

```ts
export interface PiiCandidate { loc: Loc; category: MaskCategory; text: string }
export function detectPii(content: { title: string; body: Block[] | null }, names: string[]): PiiCandidate[];
export interface FieldCandidate { loc: Loc; kind: FieldKind; label: string; text: string }
export function detectFields(content: { title: string; body: Block[] | null }): FieldCandidate[];
```

개인정보 패턴(모든 글자 단위에 적용, 먼저 찾은 것과 겹치는 후보는 버리며 이 순서로 찾는다):

| 순서 | 종류 | 규칙 |
|---|---|---|
| 1 | `rrn` | `\b\d{6}-[1-4]\d{6}\b` |
| 2 | `phone` | `\b0\d{1,2}-\d{3,4}-\d{4}\b`, `\b01[016789]\d{7,8}\b` |
| 3 | `email` | `[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}` |
| 4 | `account` | `\b\d{2,6}(?:-\d{2,6}){2,3}\b` 중 숫자가 10~14개인 것, 그리고 `(?:계좌|입금)\D{0,15}(\d{10,14})`의 숫자 부분 |
| 5 | `address` | `(?:[가-힣]+(?:특별시|광역시|특별자치시|특별자치도|도)\s)?(?:[가-힣]+(?:시|군|구)\s)+[가-힣0-9]+(?:로|길)\s?\d+(?:-\d+)?` |
| 6 | `name` | 이름 목록(두 글자 이상)의 모든 출현 |
| 7 | `name` | `(?:(?:담당 교사|담당자|담당|강사|성명|교사|대표)\s*[:：]\s*|예금주\s+)([가-힣]{2,4})(?![가-힣])`의 이름 부분. 콜론이 없는 `강사 수당` 같은 표현은 잡지 않는다. 이름 부분이 `교사`, `부서`, `업무`, `학생`, `선생`, `강사`, `기관`, `위원`이면 버린다 |

두 함수의 결과는 글자 단위 순서(`listUnits`), 같은 글자 단위에서는 `start` 순으로 정렬한다.

강조 항목 패턴(제목, 문단, 칸에 적용):

- `schoolYear`: `(\d{4})학년도`의 숫자 네 자리, label `학년도`
- `datetime`: `\d{4}\.\s?\d{1,2}\.\s?\d{1,2}\.(?:\s?\([월화수목금토일]\))?(?:\s?\d{1,2}:\d{2}(?:\s?~\s?\d{1,2}:\d{2})?)?`, label `일시`
- `amount`: `\d{1,3}(?:,\d{3})+원|\d+원`, label `금액`
- `count`: `\d+명`, label `인원`
- 이름과 값으로 구성된 줄(문단에만 적용): `^\s*(?:[가-하]\.|\d+\.|[○◦·-])?\s*([가-힣A-Za-z ]{1,12}?)\s*:\s*(\S.*?)\s*$`. 값 전체가 위의 한 패턴과 정확히 일치하면 그 종류와 줄의 이름(label)을 쓰는 후보 하나로 합치고, 그렇지 않으면 `kind: "text"` 후보를 만들고 값 안의 `datetime`·`amount`·`count` 후보를 버린다. 값이 `schoolYear` 후보를 포함하면 줄 후보를 버린다.

- [ ] **Step 1: 실패하는 시험 작성** (원문은 Task 1의 `rawContent`로 만든다)

```ts
const fee = rawContent(instructorFees[0]);   // d-0015
expect(detectPii(fee, []).map((c) => [c.loc.in === "body" && c.loc.block, c.category, c.text])).toEqual([
  [3, "name", "김가상"], [3, "phone", "010-1234-5678"], [7, "account", "123-456-789012"], [7, "name", "김가상"]]);
expect(detectPii({ title: "", body: [p("담당 교사: 김가상"), p("주소: 가상특별시 가상구 가상로 12"), p("주민 000101-3000000")] }, [])
  .map((c) => c.category)).toEqual(["name", "address", "rrn"]);
expect(detectPii({ title: "강사 수당 지급 품의", body: [p("강사의 수당을 지급")] }, [])).toEqual([]);   // 콜론이 없으면 이름으로 보지 않음
expect(detectPii({ title: "", body: [p("협조: 이가상 선생님")] }, ["이가상"]).map((c) => c.text)).toEqual(["이가상"]);
expect(detectFields({ title: "2025학년도 AI 해커톤 운영 계획", body: [p("  가. 일시: 2025. 9. 12.(금) 13:00~17:00"), p("  다. 대상: 1~2학년 희망 학생 40명")] })).toEqual([
  { loc: { in: "title", start: 0, end: 4 }, kind: "schoolYear", label: "학년도", text: "2025" },
  { loc: { in: "body", block: 0, start: 9, end: 36 }, kind: "datetime", label: "일시", text: "2025. 9. 12.(금) 13:00~17:00" },
  { loc: { in: "body", block: 1, start: 9, end: 24 }, kind: "text", label: "대상", text: "1~2학년 희망 학생 40명" },
]);
// 표의 칸 "1,200,000원"은 amount 후보(cell 포함), "1. 관련: 2025학년도 학교교육계획"은 schoolYear 후보만 남는다
```

탐지 결과가 가상 기안의 가림 위치와 맞는지는 Task 7의 첫 시험(모두 가리면 1부의 본문과 같아짐)이 확인한다. 시험의 `p(text)`는 `{ type: "p", text }`를 만드는 도우미이다.

- [ ] **Step 2:** 실패 확인. **Step 3:** 구현. **Step 4:** PASS 확인.
- [ ] **Step 5: Commit** `feat(core): 개인정보 후보와 강조 항목 후보 탐지`

---

### Task 6: 작업 문서의 편집

**Files:**
- Modify: `src/core/units.ts`(+ 시험)
- Create: `src/core/admin/workDoc.ts`, `src/core/admin/workDoc.test.ts`; `src/core/admin/types.ts`에 타입 추가

**Interfaces:**
- Consumes: Task 5의 탐지 함수, 1부의 `Field`, `Mask`, `Loc`, `getUnitText`, `unitKey`.
- Produces:

```ts
// units.ts
export function parseUnitKey(key: string): UnitRef;   // unitKey의 역함수, 형식이 틀리면 RangeError

// types.ts
export interface MarkedContent { title: string; body: Block[] | null; fields: Field[]; masks: Mask[]; dismissed: string[] }
export type WorkOrigin = "register" | "imported" | "manual";
export interface WorkDoc extends MarkedContent {
  id: string; origin: WorkOrigin; docNumber?: string; producedOn?: string; schoolYear: number;
  department?: string; typeId?: string; linkType?: string;   // linkType은 연계유형(검수 화면의 단서)
  piiCleared: string[]; reviewed: boolean; vector?: string;   // vector는 불러온 문서의 기존 벡터
}

// workDoc.ts
export type EditResult<T> = { ok: true; doc: T } | { ok: false; message: string };
export interface FieldDef { kind: FieldKind; label: string; fill: "auto" | "input" }
export function candidateKey(c: { loc: Loc; text: string }): string;   // `${unitKey(loc)}:${start}:${end}:${text}`
export function candidates(doc: MarkedContent, names: string[]): { pii: PiiCandidate[]; fields: FieldCandidate[] };
export function addMask<T extends MarkedContent>(doc: T, loc: Loc, category: MaskCategory): EditResult<T>;
export function removeMask<T extends MarkedContent>(doc: T, index: number): EditResult<T>;
export function addField<T extends MarkedContent>(doc: T, loc: Loc, def: FieldDef): EditResult<T>;
export function addSpan<T extends MarkedContent>(doc: T, key: string, loc: Loc): EditResult<T>;
export function removeSpan<T extends MarkedContent>(doc: T, key: string, index: number): EditResult<T>;  // 마지막 위치를 지우면 항목도 지움
export function updateField<T extends MarkedContent>(doc: T, key: string, patch: Partial<FieldDef>): EditResult<T>;
export function subjectSuggestions(doc: MarkedContent): Loc[];   // 주제 항목과 같은 글자가 있는 다른 위치(겹치지 않는 것만)
export function dismiss<T extends MarkedContent>(doc: T, key: string): T;
export function setBody<T extends MarkedContent>(doc: T, body: Block[] | null): EditResult<T>;   // 본문의 표시·dismissed를 지우고 제목의 표시는 유지
export function deleteBlock<T extends MarkedContent>(doc: T, block: number): EditResult<T>;
export function tableToLines<T extends MarkedContent>(doc: T, block: number): EditResult<T>;
export function defaultFill(kind: FieldKind): "auto" | "input";   // schoolYear만 auto
```

- `candidates`는 이미 지정한 가림·강조 위치와 겹치거나 `dismissed`에 있는 후보를 뺀다. 강조 항목 후보는 개인정보 후보와 겹치면 뺀다.
- `addField`는 같은 `kind`와 같은 글자(`original`)의 항목이 있으면 그 항목에 위치를 더한다. 새 항목의 key는 `schoolYear`, `subject`, 그 밖에는 `${kind}-${n}`(쓰이지 않은 가장 작은 `n`, 1부터)이다.
- 편집 함수는 `reviewed`를 바꾸지 않는다(저장소가 바꾼다, Task 10). `origin === "imported"`인 문서에 `addMask`, `removeMask`, `setBody`, `deleteBlock`, `tableToLines`를 부르면 거절한다.
- `tableToLines`는 표의 줄마다 칸 글자를 공백 하나로 이어 문단 하나로 만들고(칸 안의 `\n`은 공백으로 바꾼다), 칸 안의 위치는 문단 안의 위치로 옮기며, 뒤 블록의 번호를 `줄 수 - 1`만큼 늘린다. `deleteBlock`은 그 블록의 위치를 지우고 뒤 블록의 번호를 하나 줄인다. 두 함수 모두 `dismissed`를 비운다.

거절 문구:

| 상황 | 문구 |
|---|---|
| 위치가 이미 지정한 부분과 겹침 | `이미 지정한 부분과 겹칩니다.` |
| 학년도 항목의 글자가 숫자 네 자리가 아님 | `학년도 항목은 연도 숫자 네 자리만 선택해 주세요.` |
| 이미 주제 항목이 있는데 다른 글자로 주제 항목을 추가 | `주제 항목은 기안마다 하나만 지정할 수 있습니다.` |
| `addSpan`의 글자가 항목의 원래 값과 다름 | `선택한 글자가 이 항목의 원래 값과 다릅니다.` |
| 불러온 문서의 본문이나 가린 부분을 고침 | `불러온 기안은 본문과 가린 부분을 고칠 수 없습니다.` |
| `label`이 공백뿐 | `항목 이름을 입력해 주세요.` |

- [ ] **Step 1: 실패하는 시험 작성.** 시험 도우미: `work(content)`는 내용에 `origin: "register"`, 빈 `fields`/`masks`/`dismissed`/`piiCleared`를 붙인 `WorkDoc`, `ok(r)`는 `r.ok`를 확인하고 `r.doc`을 돌려주며, `locOf(doc, block, text)`와 `titleLoc(doc, text)`는 그 문단이나 제목에서 `text`가 처음 나타나는 위치, `loc(block, start, end)`는 문단의 위치이다. `rawFee`는 `rawContent(instructorFees[0])`(d-0015의 원문), `withCellField`는 `rawFee`의 표(블록 6) 마지막 줄 마지막 칸 `230,000원`에 금액 항목을 지정한 문서이다. Task 7과 Task 12의 시험도 이 도우미를 쓴다.

```ts
expect(parseUnitKey(unitKey({ in: "body", block: 4, cell: [2, 1] }))).toEqual({ in: "body", block: 4, cell: [2, 1] });
let d = work(rawFee);
const c = candidates(d, []);
const phone = c.pii.find((x) => x.category === "phone")!;
d = ok(addMask(d, phone.loc, "phone"));
expect(candidates(d, []).pii.some((x) => x.category === "phone")).toBe(false);
expect(addMask(d, phone.loc, "phone")).toEqual({ ok: false, message: "이미 지정한 부분과 겹칩니다." });
d = ok(addField(d, titleLoc(d, "2024"), { kind: "schoolYear", label: "학년도", fill: "auto" }));
d = ok(addField(d, locOf(d, 0, "2024"), { kind: "schoolYear", label: "학년도", fill: "auto" }));
expect(d.fields).toHaveLength(1); expect(d.fields[0].spans).toHaveLength(2);
expect(addField(work(rawFee), titleLoc(d, "2024학년도"), { kind: "schoolYear", label: "학년도", fill: "auto" }))
  .toEqual({ ok: false, message: "학년도 항목은 연도 숫자 네 자리만 선택해 주세요." });
d = ok(addField(d, titleLoc(d, "진로 특강"), { kind: "subject", label: "행사명", fill: "input" }));
expect(subjectSuggestions(d)).toHaveLength(2);           // 본문 0, 1번째 문단의 "진로 특강"
expect(addField(d, titleLoc(d, "외부 강사"), { kind: "subject", label: "행사명", fill: "input" }))
  .toEqual({ ok: false, message: "주제 항목은 기안마다 하나만 지정할 수 있습니다." });
const lined = ok(tableToLines(withCellField, 6));        // 표(블록 6, 4줄)의 "230,000원" 칸에 금액 항목이 있는 문서
expect(lined.body![9]).toEqual({ type: "p", text: "합계 230,000원" });
expect(lined.fields[0].spans).toContainEqual({ in: "body", block: 9, start: 3, end: 11 });
expect(setBody({ ...d, origin: "imported" }, null)).toEqual({ ok: false, message: "불러온 기안은 본문과 가린 부분을 고칠 수 없습니다." });
expect(ok(setBody(d, [p("새 본문")])).fields.every((f) => f.spans.every((s) => s.in === "title"))).toBe(true);
```

- [ ] **Step 2:** 실패 확인. **Step 3:** 구현. **Step 4:** PASS 확인.
- [ ] **Step 5: Commit** `feat(core): 작업 문서의 후보 정리와 가리기·강조 항목 편집`

---

### Task 7: 가리기 적용과 데이터 파일 조립

**Files:**
- Create: `src/core/admin/exportDoc.ts`, `src/core/admin/exportDoc.test.ts`

**Interfaces:**
- Consumes: Task 6의 `WorkDoc`, `candidateKey`, Task 5의 `detectPii`, 1부의 `validateContent`, `parseDataFile`, `EMBEDDING`, `MASK_TOKENS`.
- Produces:

```ts
export function maskContent(doc: MarkedContent): { ok: true; content: Content } | { ok: false; messages: string[] };
export type ExportCheck = { ok: true; doc: Omit<GianDocument, "vector"> } | { ok: false; messages: string[] };
export function exportDocument(doc: WorkDoc, typeIds: Set<string>): ExportCheck;
export function recheckPii(doc: WorkDoc, masked: Content, names: string[]): PiiCandidate[];   // 가려진 뒤의 글자에 detectPii를 다시 적용하고 piiCleared에 있는 후보만 뺌(검수 때의 dismissed는 보지 않음)
export function maxDocSerial(ids: Iterable<string>): number;   // /^d-(\d+)$/의 최댓값, 없으면 0
export function formatDocId(serial: number): string;           // 4자리 이상 0 채움: 1 → "d-0001"
export function defaultSchool(docNumbers: string[]): string | null;   // 마지막 "-" 앞부분 중 가장 많은 값
export function assembleDataFile(input: { school: string; dataVersion: string; createdAt: string; docTypes: DocType[]; documents: GianDocument[] }): DataFile;
```

- `maskContent`는 글자 단위마다 가림 위치를 앞에서부터 `MASK_TOKENS[category]`로 바꾸고, 같은 글자 단위의 강조 위치를 앞선 가림들의 길이 차이만큼 옮긴다. 강조 위치가 가림 위치와 겹치면 `「${title}」에서 가릴 부분과 강조 항목이 겹칩니다. (${단위 이름})`을 내고, 이어서 `validateContent`의 오류 문구를 그대로 붙인다. 이미 표지 글자인 위치를 같은 표지로 바꾸는 경우(불러온 문서)에도 결과가 같아야 한다.
- `exportDocument`의 추가 문구: 검수 전이면 `「${title}」은 아직 검수를 마치지 않았습니다.`, `typeId`가 없거나 `typeIds`에 없으면 `「${title}」의 기안 유형을 지정해 주세요.` 결과에는 `id`, `title`, `docNumber`, `schoolYear`, `producedOn`, `department`, `typeId`, `body`, `fields`, `masks`만 넣는다(값이 없는 선택 항목은 키를 쓰지 않는다).
- `assembleDataFile`의 `embedding`은 `{ model, dtype, dim, encoding: "base64-float32le", textRule }`를 `EMBEDDING`에서 가져오며 `remoteHost`는 넣지 않는다. `format: "gian-data"`, `formatVersion: SUPPORTED_FORMAT_VERSION`.

- [ ] **Step 1: 실패하는 시험 작성**

```ts
// 1) 가상 기안 d-0015의 원문에 탐지된 개인정보를 모두 가리면 1부의 가상 기안 본문과 같아진다
let d = work(rawContent(instructorFees[0]));
for (const c of candidates(d, []).pii) d = ok(addMask(d, c.loc, c.category));
const masked = maskContent(d);
expect(masked.ok && masked.content.body).toEqual(documents.find((x) => x.id === "d-0015")!.body);
// 2) 전화번호(13자 → 6자) 뒤의 강조 위치가 7만큼, 이모지가 앞에 있어도 정확히 옮겨진다
const e = ok(addField(ok(addMask(work({ title: "t", body: [p("😀 연락처 010-1234-5678, 금액 1,000원")] }), loc(0, 7, 20), "phone")),
  loc(0, 25, 31), { kind: "amount", label: "금액", fill: "input" }));
const r = maskContent(e);
expect(r.ok && r.content.body![0]).toEqual(p("😀 연락처 [전화번호], 금액 1,000원"));
expect(r.ok && r.content.fields[0].spans[0]).toEqual({ in: "body", block: 0, start: 18, end: 24 });
// 3) 겹치면 막는다
expect(maskContent({ ...e, fields: [{ ...e.fields[0], spans: [loc(0, 10, 25)] }] })).toMatchObject({ ok: false });
// 4) 조립한 파일은 1부의 검증을 통과한다
const file = assembleDataFile({ school: "가상고등학교", dataVersion: "2026-11", createdAt: "2026-11-29T09:00:00+09:00", docTypes, documents: [{ ...exported, vector: encodeVector(new Float32Array(384).fill(1 / Math.sqrt(384))) }] });
expect(parseDataFile(JSON.parse(JSON.stringify(file))).ok).toBe(true);
expect(maxDocSerial(["d-0036", "x-9", "d-0100"])).toBe(100); expect(formatDocId(37)).toBe("d-0037");
expect(defaultSchool(["가상고등학교-1", "가상고등학교-2", "학생자치부-3"])).toBe("가상고등학교");
// 5) recheckPii: 가린 뒤 본문에 남은 "010-9999-0000"을 찾고, 그 후보 key를 piiCleared에 넣으면 빠진다
```

- [ ] **Step 2:** 실패 확인. **Step 3:** 구현. **Step 4:** PASS 확인.
- [ ] **Step 5: Commit** `feat(core): 가리기 적용과 위치 재계산, 개인정보 재검사, 데이터 파일 조립`

---

### Task 8: 관리자용 저장소

**Files:**
- Create: `src/storage/adminDb.ts`, `src/storage/adminDb.test.ts`; `src/core/admin/types.ts`에 `AdminSettings` 추가

**Interfaces:**
- Consumes: Task 2, 6의 타입, `ADMIN`.
- Produces:

```ts
export interface AdminSettings {
  names: string[]; sensitiveWords: string[];
  school: string; dataVersion: string; lastDocSerial: number; importedEmbedding?: EmbeddingInfo;
}
export function defaultAdminSettings(): AdminSettings;   // ADMIN의 기본 목록, school "", dataVersion "", lastDocSerial 0
// DB "gian-helper-admin", 버전 1, 저장소 rows(key: docNumber) / docs(key: id) / docTypes(key: 순서) / settings(key: "settings")
export interface AdminSnapshot { rows: RegisterRow[]; docs: WorkDoc[]; docTypes: DocType[]; settings: AdminSettings }
export function loadAdmin(): Promise<AdminSnapshot>;      // rows는 order 순
export function putRows(rows: RegisterRow[]): Promise<void>;   // 주어진 행만 추가·교체
export function putDoc(doc: WorkDoc): Promise<void>;
export function deleteDoc(id: string): Promise<void>;
export function putDocTypes(types: DocType[]): Promise<void>;  // 전체 교체
export function putSettings(s: AdminSettings): Promise<void>;
export function allocateDocIds(count: number, knownIds: string[]): Promise<string[]>;  // lastDocSerial과 knownIds의 최댓값 다음부터, 같은 트랜잭션에서 lastDocSerial 갱신
export function clearAdmin(): Promise<void>;                // 네 저장소를 모두 비움
```

1부의 `teacherDb.ts`처럼 호출마다 연결을 열고 닫는다.

- [ ] **Step 1: 실패하는 시험 작성** (`fake-indexeddb/auto`, 시험마다 새 `IDBFactory`)

```ts
expect(await loadAdmin()).toEqual({ rows: [], docs: [], docTypes: [], settings: defaultAdminSettings() });
expect(await allocateDocIds(2, ["d-0036"])).toEqual(["d-0037", "d-0038"]);
await putDoc(doc("d-0037")); await deleteDoc("d-0037");
expect(await allocateDocIds(1, [])).toEqual(["d-0039"]);          // 지운 기안의 id를 다시 쓰지 않음
await putRows([row("N-2", 1), row("N-1", 0)]);
expect((await loadAdmin()).rows.map((r) => r.docNumber)).toEqual(["N-1", "N-2"]);
await clearAdmin();
expect(await loadAdmin()).toEqual({ rows: [], docs: [], docTypes: [], settings: defaultAdminSettings() });
// 선생님용 DB("gian-helper")에 replaceData로 넣은 데이터는 clearAdmin 뒤에도 loadData로 그대로 읽힌다
```

- [ ] **Step 2:** 실패 확인. **Step 3:** `idb`로 구현. **Step 4:** PASS 확인.
- [ ] **Step 5: Commit** `feat(storage): 선생님용과 분리된 관리자용 IndexedDB 저장소`

---

### Task 9: 문서 벡터 계산

**Files:**
- Modify: `src/ml/embedderClient.ts`, `src/ml/embedderClient.test.ts`, 가짜 임베더를 만드는 화면 시험 3개(`src/ui/teacher/shell.test.tsx`, `writeDraft.test.tsx`, `writeSearch.test.tsx`)

**Interfaces:**
- Consumes: 1부의 `passageText`, `EmbedRequest`/`EmbedResponse`(변경 없음), `ADMIN.embedBatch`.
- Produces:

```ts
export interface EmbedderClient {
  getState(): EmbedderState; subscribe(fn: (s: EmbedderState) => void): () => void; load(): void;
  embedQuery(query: string): Promise<Float32Array>;
  /** passageText로 만든 글자를 ADMIN.embedBatch건씩 보내고, 묶음이 끝날 때마다 onProgress(끝난 건수, 전체 건수)를 부른다. */
  embedPassages(docs: { title: string; body: Block[] | null }[], onProgress?: (done: number, total: number) => void): Promise<Float32Array[]>;
}
```

- [ ] **Step 1: 실패하는 시험 작성** (1부의 가짜 Worker 사용)

```ts
fake.emit({ type: "ready" });
const docs = Array.from({ length: 10 }, (_, i) => ({ title: `t${i}`, body: null }));
const progress: number[] = [];
const p = c.embedPassages(docs, (done) => progress.push(done));
expect(fake.sent.at(-1)).toMatchObject({ type: "embed", texts: docs.slice(0, 8).map(passageText) });
fake.emit({ type: "result", id: fake.sent.at(-1).id, vectors: docs.slice(0, 8).map(() => new Float32Array([1])) });
await vi.waitFor(() => expect(fake.sent.at(-1).texts).toHaveLength(2));
fake.emit({ type: "result", id: fake.sent.at(-1).id, vectors: [new Float32Array([1]), new Float32Array([1])] });
expect(await p).toHaveLength(10); expect(progress).toEqual([8, 10]);
```

- [ ] **Step 2:** 실패 확인. **Step 3:** 구현하고, 화면 시험의 가짜 임베더에 `embedPassages: vi.fn()`을 추가한다(`grep -rn "embedQuery: vi.fn" src`로 찾는다). **Step 4:** `npm test && npx tsc --noEmit` → PASS
- [ ] **Step 5: Commit** `feat(ml): 데이터 파일 내보내기용 문서 벡터 일괄 계산`

---

### Task 10: 관리자 경로, 저장소 훅, 목록 화면

**Files:**
- Modify: `src/ui/useHashRoute.ts`, `src/App.tsx`, `src/ui/teacher/FilePickButton.tsx`와 이를 쓰는 `TopBar.tsx`, `SetupScreen.tsx`, `SettingsScreen.tsx`
- Create: `src/ui/useHashRoute.test.ts`, `src/ui/admin/AdminApp.tsx`, `src/ui/admin/useAdminStore.ts`, `src/ui/admin/AdminNav.tsx`, `src/ui/admin/ListScreen.tsx`, `src/ui/admin/ColumnMappingForm.tsx`, `src/ui/admin/download.ts`, `src/ui/admin/list.test.tsx`, 각 `*.module.css`

**Interfaces:**
- Consumes: Task 2, 3, 6, 7, 8의 함수, Task 4의 `readBodyFile`과 `isBodyFileName`, Task 9의 `EmbedderClient`, 1부의 `Button`, `Card`, `Tag`, `ErrorAlert`, `STORAGE_ERROR`.
- Produces:

```ts
// useHashRoute.ts — 해시 문자열을 useSyncExternalStore로 구독하고 parseRoute 결과는 useMemo로 고정
export type AdminPage = { page: "list" } | { page: "settings" } | { page: "types" } | { page: "type"; id: string }
  | { page: "doc"; id: string } | { page: "export" };
export type Route = { screen: "write" } | { screen: "settings" } | ({ screen: "admin" } & AdminPage);
export function parseRoute(hash: string): Route;   // id는 decodeURIComponent, 모르는 #/admin/… 경로는 list
export function useHashRoute(): Route;

// FilePickButton.tsx — onPick이 파일 배열을 받도록 바꾼다(선생님 화면은 files[0]을 넘김)
export interface FilePickButtonProps { label: string; onPick: (files: File[]) => void; accept?: string; multiple?: boolean; variant?: ButtonProps["variant"] }

// download.ts
export type Download = (filename: string, text: string) => void;
export const downloadText: Download;   // Blob + URL.createObjectURL + <a download> 클릭, 직후 revokeObjectURL

// useAdminStore.ts — 모든 동작은 IndexedDB에 먼저 쓰고 성공하면 상태를 바꾼다
export type RegisterImport = { status: "done"; message: string; errors: string[] }
  | { status: "needs-mapping"; header: string[]; suggested: ColumnMapping } | { status: "failed"; errors: string[] };
export interface AdminStore {
  status: "loading" | "ready" | "storage-error"; snapshot: AdminSnapshot;
  importRegister(files: File[], mapping?: ColumnMapping): Promise<RegisterImport>;
  setSelected(docNumbers: string[], selected: boolean): Promise<void>;
  reapplySelection(): Promise<void>;
  importDataFile(file: File): Promise<string[]>;      // 오류 문구, 성공이면 []
  importBodies(files: File[]): Promise<{ message: string; problems: string[] }>;   // 본문 파일 여러 개를 문서번호로 찾아 넣기
  openRow(docNumber: string): Promise<string>;        // 작업 문서 id(없으면 만듦)
  addManualDoc(input: { title: string; producedOn: string; docNumber?: string }): Promise<string>;
  saveDoc(doc: WorkDoc, opts?: { reviewed?: boolean }): Promise<void>;   // reviewed를 주지 않으면 false로 저장
  deleteDoc(id: string): Promise<void>;
  saveDocTypes(types: DocType[]): Promise<void>;
  saveSettings(patch: Partial<AdminSettings>): Promise<void>;
  clearAll(): Promise<void>;
}
export function useAdminStore(): AdminStore;
export const AdminContext: React.Context<AdminStore | null>;
export function useAdmin(): AdminStore;

// AdminApp.tsx
export function AdminApp(props: { page: AdminPage; embedder: EmbedderClient; download?: Download }): JSX.Element;
```

- `App`은 `route.screen === "admin"`이면 `AdminApp`만 그리고, 그 밖의 경우에는 지금의 화면을 `TeacherApp`으로 옮겨 그린다(`useDataFile`은 `TeacherApp` 안에서만 부른다).
- `importRegister`: 모든 파일의 머리글이 같지 않으면 `함께 불러온 파일들의 열 이름이 서로 다릅니다. 파일을 하나씩 불러와 주세요.`, 필수 열이 대응되지 않으면 `needs-mapping`을 돌려준다. 성공하면 `mergeRows`의 새 행에만 `initialPicks`(전체 행 기준)의 선택을 적용하고, 메시지는 `기안 ${added}건을 목록에 추가했습니다.`이며 중복이 있으면 ` 이미 있던 기안 ${duplicates}건은 건너뛰었습니다.`를 붙인다.
- `importBodies`는 `isBodyFileName`이 거짓인 파일(같은 저장으로 생긴 `.hox`, `.pdf`, `.ozd` 등)을 세기만 하고 건너뛴다. `.odt`마다 `readBodyFile`의 `docNumber`로 목록의 행이나 작업 문서를 찾고, 행만 있으면 `openRow`처럼 작업 문서를 만든 뒤 `setBody`(Task 6)로 본문을 넣어 저장한다. 다음 경우에는 넣지 않고 `problems`에 `${파일 이름}: ${이유}`를 더한다. 이유 문구는 `readBodyFile`의 실패 문구, `목록에 없는 기안입니다. 문서등록대장을 먼저 불러오거나 기안 직접 추가로 만든 뒤 검수 화면에서 넣어 주세요.`, `이미 본문이 있습니다. 바꾸려면 검수 화면에서 넣어 주세요.`, `불러온 기안은 본문을 바꿀 수 없습니다.`이다. `message`는 `본문 ${n}건을 넣었습니다.`이고, 건너뛴 다른 형식의 파일이 있으면 ` 본문 파일이 아닌 ${k}개(.hox, .pdf 등)는 건너뛰었습니다.`를 붙인다.
- `openRow`는 문서번호가 같은 작업 문서를 찾고, 없으면 `allocateDocIds`로 id를 받아 `origin: "register"`, `body: null`, 행의 `title`·`docNumber`·`producedOn`·`schoolYear`·`cols.연계유형`으로 만든다.
- `importDataFile`은 `parseDataFile`의 오류 문구를 돌려주고, 성공하면 문서를 `origin: "imported"`, `reviewed: true`, `vector` 유지로 저장하고(같은 id는 교체), 기본 서식을 파일의 것으로 바꾸며, `school`, `dataVersion`, `importedEmbedding`, `lastDocSerial`(`maxDocSerial`과 비교해 큰 값)을 갱신한다. 기본 서식이 이미 있으면 먼저 `window.confirm("기본 서식을 불러온 파일의 것으로 바꿉니다. 계속할까요?")`.
- `school`이 비어 있으면 목록을 불러온 뒤 `defaultSchool`의 값으로 채운다.

목록 화면(`#/admin`)의 구성:

- 제목 `변환·검수`, 상단 이동(`AdminNav`): `목록`, `기본 서식`, `내보내기`, `작업 설정`, `선생님용 화면`(`#/`).
- 버튼: `문서등록대장 CSV 불러오기`(`accept=".csv,text/csv"`, `multiple`), `본문 파일 불러오기`(`multiple`, accept 없음: 「PC에 저장」의 네 파일을 함께 골라도 되도록, 설명 `K-에듀파인의 'PC에 저장'으로 받은 파일을 여러 개 한꺼번에 고를 수 있습니다. 본문 파일(.odt)만 사용합니다.`), `기존 데이터 파일 불러오기`, `기안 직접 추가`(제목, 등록일자 입력란과 `추가` 버튼; 둘 중 하나가 비면 `제목과 등록일자를 입력해 주세요.`).
- 요약 줄: `목록 ${n}건 · 선택 ${m}건 · 본문 입력 ${k}건 · 검수 완료 ${j}건`.
- 거르기: `결재유형`, `연계유형`, `공개구분`, `처리상태`의 선택 상자(첫 항목 `전체`, 나머지는 목록에 있는 값)와 `선택한 기안만` 확인란. 표는 `ADMIN.pageSize`행씩 나누고 `이전`, `다음` 버튼과 `${page} / ${pages}쪽`을 표시한다.
- 표(`aria-label="문서등록대장 목록"`)의 열: 선택 확인란(이름 `${제목} 선택`), 14개 열 전부, `표지`(`FLAG_LABELS`의 `Tag`), `상태`(`본문 없음`/`본문 입력됨`/`검수 완료`/`불러온 기안`). 제목 칸은 버튼이고 누르면 `openRow` 뒤에 `#/admin/doc/<id>`로 이동한다.
- 목록에 행이 없는 작업 문서(불러온 기안, 직접 추가한 기안)는 표 아래의 `목록에 없는 기안` 표에 제목, 상태, `삭제` 버튼으로 보인다.
- 열 대응 화면(`ColumnMappingForm`): 14개 열마다 선택 상자(첫 항목 `(없음)`, 나머지는 파일의 머리글), 필수 열에는 `(필수)`, `불러오기` 버튼은 필수 열이 모두 대응되어야 누를 수 있다.
- 저장소를 열 수 없으면 `STORAGE_ERROR` 문구를 `role="alert"`로 표시한다.

- [ ] **Step 1: 실패하는 시험 작성** (`useHashRoute.test.ts`, `list.test.tsx`)

```ts
expect(parseRoute("#/admin/doc/d-0001")).toEqual({ screen: "admin", page: "doc", id: "d-0001" });
expect(parseRoute("#/admin/zzz")).toEqual({ screen: "admin", page: "list" });
expect(parseRoute("#/settings")).toEqual({ screen: "settings" });
// list.test.tsx: window.location.hash = "#/admin"; render(<App embedder={fakeEmbedder()} />)
await user.upload(screen.getByLabelText("문서등록대장 CSV 불러오기 입력"), cp949File);   // Task 1의 CP949 파일
expect(await screen.findByText("기안 47건을 목록에 추가했습니다.")).toBeInTheDocument();
expect(screen.getByText("목록 47건 · 선택 36건 · 본문 입력 0건 · 검수 완료 0건")).toBeInTheDocument();
await user.upload(screen.getByLabelText("문서등록대장 CSV 불러오기 입력"), cp949File);
expect(await screen.findByText("기안 0건을 목록에 추가했습니다. 이미 있던 기안 47건은 건너뛰었습니다.")).toBeInTheDocument();
await user.selectOptions(screen.getByLabelText("결재유형"), "접수");
expect(within(screen.getByRole("table", { name: "문서등록대장 목록" })).getAllByRole("row")).toHaveLength(5);   // 머리글 + 접수 4건
await user.click(screen.getByRole("checkbox", { name: "2023학년도 코딩 캠프 운영 계획 선택" }));   // 다시 불러와도 유지
await user.click(screen.getByRole("button", { name: "2025학년도 2학기 AI 해커톤 운영 계획" }));
expect(window.location.hash).toMatch(/^#\/admin\/doc\/d-0001$/);
// 열 이름이 다른 CSV("번호,제목,일자")는 열 대응 화면을 띄우고, 대응을 고른 뒤 불러오면 행이 들어온다
await user.upload(screen.getByLabelText("본문 파일 불러오기 입력"), [...threeOdtFiles, hoxFile, pdfFile, notListedOdt]);
expect(await screen.findByText("본문 3건을 넣었습니다. 본문 파일이 아닌 2개(.hox, .pdf 등)는 건너뛰었습니다.")).toBeInTheDocument();
expect(screen.getByRole("alert")).toHaveTextContent("목록에 없는 기안입니다.");   // notListedOdt: 목록에 없는 문서번호
expect(screen.getByText("목록 47건 · 선택 36건 · 본문 입력 3건 · 검수 완료 0건")).toBeInTheDocument();
// 같은 세 파일을 다시 올리면 "본문 0건을 넣었습니다."와 "이미 본문이 있습니다." 3건
// 선생님 화면의 기존 시험(npm test)이 FilePickButton 변경 뒤에도 그대로 통과한다
```

- [ ] **Step 2:** 실패 확인. **Step 3:** 구현. **Step 4:** `npm test` PASS
- [ ] **Step 5: Commit** `feat(ui): 관리자 경로와 문서등록대장 목록 화면`

---

### Task 11: 작업 설정 화면

**Files:**
- Create: `src/ui/admin/AdminSettingsScreen.tsx`(+ css), `src/ui/admin/settings.test.tsx`

**Interfaces:**
- Consumes: Task 10의 `useAdmin`.
- Produces: `#/admin/settings` 화면 `AdminSettingsScreen()`.

구성(입력란마다 `저장` 버튼, 목록은 한 줄에 하나):

| 영역 | 내용 |
|---|---|
| `데이터 파일 정보` | `학교 이름`, `데이터 버전`(설명 `예: 2026-11`). 버전이 `^\d{4}-\d{2}$`가 아니면 `데이터 버전은 2026-11처럼 연도와 월로 입력해 주세요.` |
| `이름 목록` | 여러 줄 입력란(설명 `교직원과 강사의 이름을 한 줄에 하나씩 붙여 넣어 주세요. 이 PC의 관리자용 저장소에만 보관합니다.`) |
| `민감한 업무 영역의 단어` | 여러 줄 입력란. 저장하면 목록의 표지가 다시 계산된다. 옆의 `처음 선택 다시 적용` 버튼은 `window.confirm("모든 행의 선택을 처음 선택 규칙으로 다시 정합니다. 직접 바꾼 선택은 사라집니다.")` 뒤에 `reapplySelection`을 부른다 |
| `작업 내용 삭제` | `작업 내용 모두 삭제` 버튼. `window.confirm("작업 내용을 모두 삭제합니다. 가려지지 않은 원문, 이름 목록, 목록, 기본 서식이 이 PC에서 지워지며 되돌릴 수 없습니다.")` 뒤에 `clearAll` |

- [ ] **Step 1: 실패하는 시험 작성.** 이름 목록 `김가상\n\n 이가상 `을 저장하면 `settings.names`가 `["김가상", "이가상"]`이 되고, 민감 단어에 `코딩`을 더해 저장하면 `민감 업무` 표지가 붙는 행이 7건 늘며(코딩 캠프의 계획·품의·보고 6건과 2023학년도 계획), `처음 선택 다시 적용`(confirm은 `vi.spyOn(window, "confirm").mockReturnValue(true)`) 뒤에 요약이 `선택 30건`이 된다. `작업 내용 모두 삭제`에서 confirm이 `false`면 아무것도 지우지 않고, `true`면 목록이 비고 선생님용 DB는 그대로이다.
- [ ] **Step 2:** 실패 확인. **Step 3:** 구현. **Step 4:** PASS 확인.
- [ ] **Step 5: Commit** `feat(ui): 관리자 작업 설정과 작업 내용 모두 삭제`

---

### Task 12: 검수 화면

**Files:**
- Create: `src/ui/admin/DocReviewScreen.tsx`, `MarkedSourceView.tsx`, `SelectionToolbar.tsx`, `CandidatePanel.tsx`, `MarkList.tsx`, `BodyInput.tsx`, `selectionLoc.ts`(각 css), `src/ui/admin/selectionLoc.test.ts`, `src/ui/admin/review.test.tsx`

**Interfaces:**
- Consumes: Task 4의 `readBodyFile`, Task 6의 편집 함수, Task 7의 `maskContent`, Task 10의 `useAdmin`, `parseUnitKey`.
- Produces:

```ts
// selectionLoc.ts — 글자 단위 요소에는 data-unit={unitKey(ref)}를 붙이고, 그 안에는 그 단위의 글자만 넣는다(표지 이름 등은 title 속성으로)
export type SelectionResult = { ok: true; loc: Loc; text: string } | { ok: false; reason: "empty" | "multi-unit" };
export function selectionToLoc(root: HTMLElement, sel: Selection | null): SelectionResult;
// MarkedSourceView — DocReviewScreen과 TemplateEditor(Task 13)가 함께 사용
export interface MarkedSourceViewProps {
  content: MarkedContent; pii: PiiCandidate[]; fieldCands: FieldCandidate[]; locked: boolean;
  onSelection(r: SelectionResult): void; onDeleteTable?(block: number): void; onTableToLines?(block: number): void;
}
// BodyInput — 본문 파일(.odt) 하나 선택과 "본문 없이 목록만", 그리고 onBody(body: Block[] | null)
export interface BodyInputProps { docNumber?: string; onBody(body: Block[] | null): void; allowEmpty: boolean; disabled: boolean }
```

화면(`#/admin/doc/<id>`)의 구성:

- 머리: 제목, 문서번호, 등록일자, 학년도, 상태 `Tag`(`검수 완료`이면 success). 없는 id이면 `기안을 찾을 수 없습니다.`와 `목록으로` 링크.
- `기안 정보`: `기안 유형` 선택 상자(유형이 없으면 `기안 유형을 먼저 만들어 주세요.`와 `#/admin/types` 링크), 옆에 `연계유형: ${linkType}` 단서, `부서` 입력란.
- `본문 입력`(`BodyInput`): `본문 파일 선택` 버튼(`accept=".odt"`, 설명 `K-에듀파인의 'PC에 저장'으로 받은 본문 파일(.odt)을 선택해 주세요.`)과 `본문 없이 목록만`(목록만 있는 기안으로 내보냄). `readBodyFile`이 실패하면 그 문구를 `role="alert"`로 표시하고 본문을 바꾸지 않는다. 파일의 문서번호가 있고 이 기안의 문서번호와 다르면 `window.confirm("선택한 파일의 문서번호(${파일})가 이 기안의 문서번호(${기안})와 다릅니다. 그래도 넣을까요?")`. 본문에 지정한 항목이 있으면 `window.confirm("본문을 바꾸면 본문에 지정한 항목이 모두 지워집니다. 계속할까요?")`. 불러온 기안이면 버튼 대신 `불러온 기안은 본문과 가린 부분을 고칠 수 없습니다.`를 표시한다.
- `본문`(`MarkedSourceView`): 제목과 블록을 그리고, 가린 위치는 회색 배경과 `title="가림: ${MASK_TOKENS[category]}"`, 강조 위치는 1부 `Highlight`의 field 색과 `title=label`, 후보는 점선 테두리로 구분한다. 표는 `colSpan`, `rowSpan`, `th`를 그대로 쓰고, 표 위에 `표 삭제`, `글자 줄로 바꾸기` 버튼을 둔다(`locked`이면 숨김). 본문이 `null`이면 `본문이 없습니다. 목록만 있는 기안으로 내보냅니다.`
- 선택 도구(`SelectionToolbar`): `document`의 `selectionchange`에서 `selectionToLoc`을 계산해 마지막 결과를 보관하고, 버튼은 `onMouseDown`에서 `preventDefault()`한다. 표시: `선택한 글자: 「${text}」`(없으면 `본문에서 글자를 선택해 주세요.`, 여러 단위이면 `글자 단위 하나(제목, 문단 하나, 표의 칸 하나) 안에서만 선택할 수 있습니다.`). 버튼: 가림 종류 선택 상자(이름/전화번호/계좌번호/이메일/주민등록번호/주소)와 `가리기`, 항목 이름 입력란·종류 선택 상자(학년도/주제/일시/금액/인원/글자)와 `강조 항목으로 지정`, 기존 항목 선택 상자와 `이 항목에 위치 추가`. 편집 함수가 거절하면 그 문구를 `role="alert"`로 표시한다.
- `후보`(`CandidatePanel`): `개인정보 후보 ${n}건` 목록(줄마다 `${종류}: ${text}`와 `가리기`, `무시`)과 `개인정보 후보 모두 가리기`, `강조 항목 후보 ${n}건` 목록(`${label}(${종류}): ${text}`와 `확정`, `무시`)과 `강조 항목 후보 모두 확정`. 주제 항목이 있고 `subjectSuggestions`가 있으면 `같은 표현이 ${n}곳 더 있습니다.`와 `모두 추가`.
- `지정한 항목`(`MarkList`): 가린 위치마다 `해제`, 강조 항목마다 이름 입력란·종류·`자동 계산` 확인란(학년도만), 위치마다 `위치 삭제`.
- `검수 완료` 버튼: 유형이 없으면 `기안 유형을 지정해 주세요.`, `maskContent`가 실패하면 그 문구를 표시하고, 성공하면 `saveDoc(doc, { reviewed: true })` 뒤에 `검수를 마쳤습니다.` 모든 편집은 `saveDoc(doc)`(검수 완료가 풀림)으로 저장한다.

- [ ] **Step 1: 실패하는 시험 작성** (`selectionLoc.test.ts`, `review.test.tsx`는 jsdom)

```ts
// selectionLoc: <p data-unit="b0">가나<mark>다라</mark>마</p>에서 "나다"를 고른 Range → { loc: { in:"body", block:0, start:1, end:3 }, text:"나다" }
// 두 문단에 걸친 Range → { ok:false, reason:"multi-unit" }
// review.test.tsx: CSV를 불러오고 d-0015 행을 연 뒤 "본문 파일 선택 입력"에 d-0015의 .odt를 올린다
expect(await screen.findByText("개인정보 후보 4건")).toBeInTheDocument();
await user.click(screen.getByRole("button", { name: "개인정보 후보 모두 가리기" }));
expect(screen.getByText("개인정보 후보 0건")).toBeInTheDocument();
await user.click(screen.getByRole("button", { name: "강조 항목 후보 모두 확정" }));
selectText(unitElement("title"), "진로 특강"); document.dispatchEvent(new Event("selectionchange"));
await user.type(screen.getByLabelText("항목 이름"), "행사명");
await user.selectOptions(screen.getByLabelText("항목 종류"), "주제");
await user.click(screen.getByRole("button", { name: "강조 항목으로 지정" }));
await user.click(screen.getByRole("button", { name: "모두 추가" }));
await user.click(screen.getByRole("button", { name: "검수 완료" }));
expect(screen.getByText("기안 유형을 지정해 주세요.")).toBeInTheDocument();
// 유형을 고르고 검수 완료 → "검수를 마쳤습니다.", 상태 Tag "검수 완료"; 이후 후보 하나를 무시하면 상태가 "본문 입력됨"으로 돌아감
// 같은 문서에 d-0027의 .odt를 다시 올림 → 문서번호 확인 confirm, 이어서 항목 삭제 confirm. false면 본문 유지, true면 본문의 항목이 사라지고 제목의 주제 항목은 남음
// 본문 책갈피가 없는 .odt를 올리면 "이 파일에서 본문 영역을 찾지 못했습니다."로 시작하는 안내가 보이고 본문은 그대로임
// 표가 있는 d-0001의 .odt를 올리고 "글자 줄로 바꾸기"를 누르면 표가 사라지고 문단 수가 표의 줄 수만큼 늘어남
// 불러온 기안(가상 데이터 파일을 기존 데이터 파일로 불러옴)을 열면 "본문 파일 선택"과 "가리기" 버튼이 없음
```

`selectText(el, text)`는 시험 도우미로, `el` 아래의 글자 노드를 순서대로 훑어 `text`의 처음 출현을 덮는 `Range`를 만들고 `getSelection().addRange`로 선택한다.

- [ ] **Step 2:** 실패 확인. **Step 3:** 구현. **Step 4:** PASS 확인.
- [ ] **Step 5: Commit** `feat(ui): 본문 입력, 후보 확정, 선택 영역 지정을 갖춘 검수 화면`

---

### Task 13: 기본 서식 화면

**Files:**
- Create: `src/core/admin/template.ts`, `src/core/admin/template.test.ts`, `src/ui/admin/TypesScreen.tsx`, `src/ui/admin/TemplateEditor.tsx`(각 css), `src/ui/admin/types.test.tsx`

**Interfaces:**
- Consumes: Task 7의 `maskContent`, Task 6의 편집 함수, Task 12의 `MarkedSourceView`, `SelectionToolbar`, `CandidatePanel`, `MarkList`, Task 10의 `useAdmin`, 1부의 `setUnitText`, `validateContent`.
- Produces:

```ts
// template.ts
export const PLACEHOLDERS: Record<FieldKind, string> = {
  schoolYear: "0000", subject: "○○ 행사", datetime: "0000. 0. 0.(요일) 00:00~00:00",
  amount: "0,000,000원", count: "00명", text: "○○",
};   // 1부 가상 데이터(fixtures/authoring/index.ts)의 서식 자리 표시 값과 같다
/** 가려진 뒤의 기안에서 강조 위치의 글자를 종류별 자리 표시 값으로 바꾸고 위치를 다시 계산한다. masks는 버린다(가림 표지 글자는 본문에 남는다). */
export function templateFromDocument(content: Content): { title: string; body: Block[]; fields: Field[] };
/** 글자 단위 하나의 글자를 바꾸고, 그 단위에 있던 강조 위치를 지운다(위치가 하나도 남지 않은 항목은 지운다). */
export function setUnitTextClearing<T extends MarkedContent>(doc: T, ref: UnitRef, text: string): T;
```

서식 본문은 「PC에 저장」으로 만들 수 없으므로(결재된 기안만 저장된다) 검수한 기안에서 가져온다.

- `TypesScreen`: 유형마다 이름, `사용하는 기안 ${n}건`, `편집` 링크, `삭제` 버튼. 사용하는 기안이 있으면 삭제를 막고 `이 유형을 사용하는 기안이 ${n}건 있습니다.`를 표시한다. `유형 이름` 입력란과 `유형 추가` 버튼은 id를 `type-${n}`(쓰이지 않은 가장 작은 두 자리 `n`, `type-01`부터)으로 만들고, 빈 이름은 `유형 이름을 입력해 주세요.`
- `TemplateEditor`: `유형 이름`, `검수한 기안에서 가져오기` 선택 상자(이 유형으로 검수 완료한 기안이 먼저, 그 뒤에 나머지 검수 완료 기안)와 `가져오기` 버튼. 가져오면 `maskContent` 결과에 `templateFromDocument`를 적용한다. 서식에 이미 내용이 있으면 `window.confirm("지금 서식을 지우고 선택한 기안으로 바꿉니다. 계속할까요?")`. 검수한 기안이 없으면 `검수를 마친 기안이 있어야 서식을 만들 수 있습니다.`
- 글자 고치기: 제목과 각 문단·칸 옆에 `글자 고치기` 버튼을 두고, 누르면 그 단위의 글자를 여러 줄 입력란으로 고친 뒤 `적용`(`setUnitTextClearing`)한다. 그 단위에 강조 위치가 있었으면 `이 부분의 강조 항목이 지워집니다. 필요하면 다시 지정해 주세요.`를 표시한다. 칸 안의 `\n`은 그대로 둔다.
- 검수 화면과 같은 선택 도구·강조 항목 후보·지정한 항목, 그리고 표 삭제와 글자 줄 바꾸기를 쓴다. 가리기와 개인정보 후보는 보이지 않는다. 편집하는 동안은 `MarkedContent`(`masks: []`, `dismissed`는 화면 상태)로 다루고, `저장`을 누르면 `validateContent`가 통과한 경우에만 `{ id, name, template: { title, body, fields } }`로 `saveDocTypes`에 쓴다. 저장 뒤 `서식을 저장했습니다.`

- [ ] **Step 1: 실패하는 시험 작성**

```ts
// template.test.ts — 1부 가상 기안 d-0001(가려진 뒤의 내용)
const t = templateFromDocument(documents.find((d) => d.id === "d-0001")!);
expect(t.title).toBe("0000학년도 2학기 ○○ 행사 운영 계획");
expect(t.fields.find((f) => f.kind === "schoolYear")!.spans[0]).toEqual({ in: "title", start: 0, end: 4 });
expect(t.fields.find((f) => f.kind === "subject")!.spans[0]).toEqual({ in: "title", start: 12, end: 17 });
expect(validateContent({ ...t, masks: [] }, "t")).toEqual([]);
expect(JSON.stringify(t)).not.toContain("AI 해커톤");
const cleared = setUnitTextClearing({ ...t, masks: [], dismissed: [] }, { in: "title" }, "새 제목");
expect(cleared.fields.every((f) => f.spans.every((s) => s.in !== "title"))).toBe(true);
// types.test.tsx: 유형 "운영 계획"을 추가하면 type-01 편집 링크가 생긴다. 검수 완료한 기안(관리자용 저장소에 미리 넣음)을
// "검수한 기안에서 가져오기"로 가져와 저장하면 snapshot.docTypes[0].template.title이 "0000학년도 …"로 시작한다.
// 한 문단을 "글자 고치기"로 바꾸면 그 문단의 강조 항목이 사라지고 안내 문구가 보인다. 검수 완료한 기안이 이 유형을 쓰면 "삭제"가 막힌다.
```

- [ ] **Step 2:** 실패 확인. **Step 3:** 구현. **Step 4:** PASS 확인.
- [ ] **Step 5: Commit** `feat(ui): 검수한 기안으로 기본 서식을 만드는 화면`

---


### Task 14: 내보내기 화면

**Files:**
- Create: `src/ui/admin/ExportScreen.tsx`(+ css), `src/ui/admin/export.test.tsx`

**Interfaces:**
- Consumes: Task 7의 `exportDocument`, `recheckPii`, `assembleDataFile`, `candidateKey`, Task 9의 `embedPassages`, 1부의 `parseDataFile`, `encodeVector`, `embeddingMatches`, `formatDataVersion`, `useEmbedderState`, Task 10의 `Download`.
- Produces: `#/admin/export` 화면 `ExportScreen({ embedder, download })`.

화면은 위에서 아래로 검사 결과를 보여 주고, 막는 항목이 없을 때만 `데이터 파일 내보내기` 버튼을 누를 수 있다.

| 순서 | 검사 | 표시와 동작 |
|---|---|---|
| 1 | 데이터 파일 정보 | `학교 이름`이나 형식에 맞는 `데이터 버전`이 없으면 `작업 설정에서 학교 이름과 데이터 버전을 입력해 주세요.`(`#/admin/settings` 링크). 있으면 `${school} · ${formatDataVersion(dataVersion)}` |
| 2 | 기안 유형 | 유형이 없으면 `기안 유형을 하나 이상 만들어 주세요.` |
| 3 | 대상 | `내보낼 기안 ${n}건`(검수 완료), `검수 대기 ${m}건은 내보내지 않습니다.`(m > 0일 때). n이 0이면 막는다 |
| 4 | 문서별 오류 | `exportDocument`가 실패한 문서마다 문구와 `검수 화면으로` 링크 |
| 5 | 개인정보 재검사 | `recheckPii`의 후보마다 `「${title}」 ${종류}: ${text}`, `개인정보 아님`(`piiCleared`에 key를 더해 `saveDoc(doc, { reviewed: true })`), `검수 화면으로`. 남은 후보가 있으면 `가려진 뒤의 본문에 개인정보로 보이는 글자가 ${k}건 남아 있습니다. 건별로 확인해 주세요.` |

- 내보내기: 임베더가 `ready`가 아니면 `load()`를 부르고 1부와 같은 내려받기 진행률(`검색 모델을 내려받는 중 ${percent}%`)을 표시한 뒤 `ready`를 기다린다. 불러온 기안이고 `importedEmbedding`이 `embeddingMatches`를 통과하면 기존 `vector`를 쓰고, 나머지만 `embedPassages`로 계산하며 `벡터 계산 중 ${done}/${total}`을 표시한다. 조립한 파일을 `parseDataFile`로 다시 검증하여 실패하면 그 문구를 표시하고 내려받지 않는다. 성공하면 `download(\`gian-data-${dataVersion}.json\`, JSON.stringify(file, null, 1) + "\n")`를 부른다.
- 내려받은 뒤: `데이터 파일을 내려받았습니다. 원문이 이 PC에 남아 있으므로, 데이터 파일을 교내 공유 드라이브에 올린 뒤 작업 내용을 삭제해 주세요.`와 `작업 내용 모두 삭제` 버튼(Task 11과 같은 확인 문구).
- 모델을 내려받지 못하면 `검색 모델을 내려받지 못했습니다. 네트워크를 확인한 뒤 다시 시도해 주세요.`와 `다시 시도`.

- [ ] **Step 1: 실패하는 시험 작성.** 시험은 `putDoc`, `putDocTypes`, `putSettings`로 관리자용 저장소에 상태를 미리 넣고 `#/admin/export`를 그린다. 원문에 `010-9999-0000`이 있지만 검수 때 그 후보를 `무시`한 기안으로 재검사를 확인한다. 가짜 임베더는 처음 `idle`이고, `load`가 불리면 `ready`로 바뀌며, `embedPassages`는 길이 384의 정규화 벡터를 돌려준다. 검수 완료한 기안 1건과 유형 1개가 있는 상태에서:

```ts
expect(screen.getByRole("button", { name: "데이터 파일 내보내기" })).toBeDisabled();   // 학교 이름 없음
// 작업 설정에서 학교 이름 "가상고등학교", 버전 "2026-11" 저장 → 버튼 활성
// 가린 뒤 본문에 "010-9999-0000"이 남은 기안이 있으면 버튼 비활성, "개인정보 아님"을 누르면 활성
await user.click(screen.getByRole("button", { name: "데이터 파일 내보내기" }));
await waitFor(() => expect(download).toHaveBeenCalledTimes(1));
const [name, text] = download.mock.calls[0];
expect(name).toBe("gian-data-2026-11.json");
const parsed = parseDataFile(JSON.parse(text));
expect(parsed.ok).toBe(true);
expect(text).not.toContain("이가상");          // 기안(접수)자 이름이 없다
expect(text).not.toContain("010-1234-5678");   // 원문의 개인정보가 없다
expect(embedder.embedPassages).toHaveBeenCalledWith([expect.objectContaining({ body: expect.any(Array) })], expect.any(Function));
// 불러온 기안만 있으면 embedPassages를 부르지 않고 기존 vector를 그대로 쓴다
```

- [ ] **Step 2:** 실패 확인. **Step 3:** 구현. **Step 4:** PASS 확인.
- [ ] **Step 5: Commit** `feat(ui): 개인정보 재검사와 벡터 계산을 거치는 데이터 파일 내보내기`

---

### Task 15: 끝에서 끝까지 확인과 문서

**Files:**
- Create: `src/ui/admin/endToEnd.test.tsx`
- Modify: `README.md`

**Interfaces:**
- Consumes: 앞 Task의 모든 화면과 `fixtures/admin/`.

- [ ] **Step 1: 끝에서 끝까지 시험 작성.** 하나의 시험에서 다음을 차례로 확인한다(가짜 임베더와 `download = vi.fn()` 사용).
  1. `#/admin`에서 CP949 CSV를 불러오고, 작업 설정에 이름 목록 `김가상`과 학교 이름 `가상고등학교`(목록에서 자동으로 채워졌는지 먼저 확인), 버전 `2026-11`을 저장한다.
  2. `#/admin/types`에서 `운영 계획`, `강사 수당 지급 품의`, `결과 보고`를 추가한다(서식 본문은 3번 뒤에 만든다).
  3. 목록 화면의 `본문 파일 불러오기`로 본문 파일 3건을 한꺼번에 올린 뒤, 각 기안(d-0001, d-0015, d-0027에 해당하는 행)을 연다. 작업 문서의 id는 발급 순서대로 정해지므로 1부의 가상 기안 id와 같지 않다. 문서마다 개인정보 후보와 강조 항목 후보를 모두 확정하고, 제목에서 주제를 지정해 `모두 추가`를 누르고, 유형을 골라 검수를 마친다. 목록만 있는 기안 하나(`학생자치부-1270`)는 `본문 없이 목록만`으로 검수를 마친다. 그다음 `운영 계획`의 서식을 d-0001에 해당하는 기안에서 가져와 저장한다.
  4. 내보내기를 눌러 받은 글자를 `parseDataFile`로 검증하고, `window.location.hash = "#/"`로 옮겨 선생님용 화면에서 그 파일을 불러온다.
  5. 선생님 화면에서 `진로 특강 강사 수당`으로 검색하면(가짜 임베더가 `ready`가 아니므로 키워드 검색) `2024학년도 진로 특강 외부 강사 수당 지급 품의`가 결과에 있고, 고르면 원문에 `○○○`와 `[전화번호]`가 보이며 `010-1234-5678`은 보이지 않는다. 초안을 만들면 제목의 학년도가 현재 학년도로 바뀐다.
- [ ] **Step 2:** `npx vitest run src/ui/admin/endToEnd.test.tsx` PASS, 이어서 `npm test && npm run build` PASS
- [ ] **Step 3: 실제 브라우저 확인.** `npm run build` 뒤에 `.claude/launch.json`의 `gian-preview`로 미리보기를 열고 `#/admin`에서 Step 1의 1~4를 손으로 진행한다. 이번에는 실제 검색 모델로 벡터를 계산한다. 이어서 사용자의 실제 견본 `.odt`를 `기안 직접 추가`로 만든 기안(문서번호 없이)의 검수 화면에서 올려, 들여쓰기와 문단이 PDF와 같게 보이고 결재란이 들어오지 않는지 화면으로 확인한 뒤, 그 기안을 삭제하고 `작업 내용 모두 삭제`로 미리보기 브라우저의 작업 저장소를 비운다. 화면 갈무리를 남기지 않는다. 받은 파일을 `#/`에서 불러와 `진로 특강 강사 수당` 검색이 의미 검색으로 동작하는지(`유사도` 표지) 확인한다. 콘솔 오류가 없고 네트워크 요청이 같은 출처와 `huggingface.co`뿐인지 확인한다.
- [ ] **Step 4: README 갱신.** "현재 구현된 범위"에 변환·검수 화면을 더하고, `## 변환·검수 화면` 절에 사용 순서(위 "전체 흐름"의 도식을 코드의 경로와 문구에 맞춘 Mermaid 도식 포함), 본문 입력 방식(「PC에 저장」의 `.odt`만 사용하고 여러 파일을 한꺼번에 올리면 문서번호로 찾아 넣는다는 점, 본문 책갈피 밖의 결재란은 읽지 않는다는 점), 본문 안의 표를 실제 파일로 확인했는지 여부, 작업 내용 삭제 권유를 적는다. 가상 데이터 절에 `fixtures/admin/`과 `npm run fixture:admin`을 더한다. 커밋하기 전에 README의 모든 Mermaid 도식이 오류 없이 그려지는지 확인한다.
- [ ] **Step 5: Commit** `docs: README에 변환·검수 화면의 사용 순서와 도식 추가` (시험 파일은 `test(ui): 변환·검수부터 선생님 화면까지 끝에서 끝까지 시험`으로 따로 커밋)
