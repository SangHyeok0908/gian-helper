# 기안 작성 도우미 3부: 브라우저 모델의 자동 교체, PC 사양 검사, 품질 측정 화면 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** WebGPU를 쓸 수 있는 PC에서는 [초안 만들기] 뒤에 브라우저 안의 모델이 과거 주제가 남은 표현의 교체 목록을 제안하고, 검증을 통과한 교체만 초안에 적용하며, `#/eval`에서 후보 모델 3개의 품질을 표로 비교한다. WebGPU가 없는 PC에서는 1부의 동작이 한 글자도 바뀌지 않는다.

**Architecture:** 모델과의 약속(교체 목록 JSON)의 해석, 검증, 적용, 되돌리기는 `src/core/edits.ts`의 순수 함수로 만들고, 모델에 보내는 문장은 `src/core/prompt.ts`에 더한다. WebLLM 엔진은 1부의 임베딩 모델처럼 Web Worker에서 실행하며(`src/ml/generator.worker.ts`), 화면 쪽에서는 `src/ml/generatorClient.ts`가 WebLLM을 동적으로 불러와 엔진을 다룬다. PC 사양 검사(`src/ml/capability.ts`)의 결과와 자동 교체의 사용 여부는 선생님용 저장소의 `settings`에 보관한다. 품질 측정 화면(`src/ui/eval/`)은 따로 나뉜 묶음으로 불러오며, 측정 지표와 통과 판정은 `src/core/evalMetrics.ts`에 둔다.

**Tech Stack:** 1부·2부와 같음(Node 23, Vite 8, React 19, TypeScript 7, Vitest 5 + jsdom + Testing Library, zod 4, idb 8 + fake-indexeddb, @huggingface/transformers 4, fflate, tsx). 새 의존성은 `@mlc-ai/web-llm` `0.2.89`(Apache-2.0) 하나이다. WebGPU 타입은 TypeScript 7의 `lib.dom`에 들어 있으므로 따로 설치하지 않는다.

**Spec:** `docs/superpowers/specs/2026-11-25-gian-helper-design.md` (이 계획은 14절의 구축 순서 3, 즉 9.4절의 자동 교체, 9.5절의 PC 사양 검사, 7.1절 4단계의 내려받기 제안, 12절의 자동 교체 품질 측정을 다룬다. 7.2절의 상태 표지 "이 PC에서 자동 생성", 7.3절의 [중지]와 건별 되돌리기, 9.2절의 세 번째 색, 11절의 사용 기록 중 `autoApplied`·`autoDiscarded`도 이 계획에서 채운다.)

## Global Constraints

- 기안 본문, 요청 문장, 초안을 네트워크로 전송하지 않는다. 모델은 이 PC의 브라우저 안에서만 실행된다. 네트워크 요청은 웹페이지 자신, `https://huggingface.co`(하위 도메인과 `*.hf.co` 포함), `https://raw.githubusercontent.com`에만 허용한다. CSP의 `connect-src`는 정확히 `'self' https://huggingface.co https://*.huggingface.co https://*.hf.co https://raw.githubusercontent.com`이다.
- 모델은 본문을 다시 작성하지 않는다. 초안이 바뀌는 경로는 `core/edits`의 `applyEdits`가 검증을 통과한 `{find, replace}`를 적용하는 것 하나뿐이며, 표의 구조(줄, 칸, 병합)는 바뀌지 않는다.
- 자동 교체의 실패(WebGPU 없음, 내려받기 실패, 시간 초과, JSON이 아님, 모든 교체가 버려짐)는 치환 초안의 사용을 막지 않는다. WebGPU가 없는 PC에서 1부와 2부의 모든 시험이 그대로 통과해야 한다.
- `src/core/`는 DOM, 네트워크, IndexedDB, WebLLM을 사용하지 않는다.
- `@mlc-ai/web-llm`은 `0.2.89`로 고정하고(`^` 없이), Worker와 동적 `import()`로만 불러온다. 선생님 화면의 첫 묶음 크기가 WebLLM만큼 커지지 않아야 한다.
- 사용 기록에는 요청 문장, 초안의 글자, 모델이 제안한 `find`·`replace` 글자를 저장하지 않는다. 건수만 저장한다.
- 특수한 응답 헤더(COOP/COEP)가 있어야 동작하는 기능은 사용하지 않는다. 화면 이동은 해시 경로(`#/`, `#/settings`, `#/eval`, `#/admin…`)만 사용한다.
- 대상 브라우저는 Windows의 최신 Chrome과 Edge이다. 성능의 하한은 2019년형 LG gram 15U590(Intel Core i5-8265U, 메모리 16GB, Intel UHD Graphics 620)이다.
- 화면의 문구는 이 계획과 설계 문서에 적힌 한국어 문구를 글자 그대로 사용한다.
- 어떤 모델을 채택할지와 자동 교체의 기본값을 켤지는 `#/eval`의 측정 표를 보고 개발자(사용자)가 결정한다. 이 계획은 그 결정을 대신하지 않는다.
- 커밋 제목은 `type(scope): 한국어 설명` 형식으로 쓰고, 커밋 메시지와 PR 설명에 작성 도구를 밝히는 줄(Co-Authored-By, "Generated with" 등)을 넣지 않는다.
- README와 `docs/`에 흐름을 설명할 때에는 ` ```mermaid ` 도식을 함께 넣고, 커밋하기 전에 도식이 오류 없이 그려지는지 확인한다(CLAUDE.md).
- 원격 저장소로 올리거나 배포하는 작업은 이 계획에 포함하지 않으며, 사용자가 따로 지시한다.

## Review Focus

설계 문서가 암시하지만 놓치기 쉬운 입력과 상황이다. 각 항목의 시험은 괄호 안의 Task에 포함되어 있다.

1. 모델이 실행되는 동안 선생님이 초안을 고치거나, [초안 만들기]를 다시 누르거나, 다른 기안을 고르면, 늦게 도착한 교체 목록이 새 초안에 적용되지 않아야 한다. 같은 초안을 고친 경우에는 고친 뒤의 초안을 기준으로 다시 검증하여, 사라진 `find`는 버려야 한다. (Task 9)
2. `find`가 `[확인 필요]`·`○○○` 같은 표지나 선생님이 입력한 값("겨울 AI 해커톤")과 일부만 겹쳐도 버려야 하고, 표의 칸 구분 기호(` | `)를 넘는 `find`는 어느 글자 단위에도 없으므로 버려야 한다. (Task 3)
3. 모델의 출력이 ` ```json ` 울타리나 `<think>…</think>`로 감싸여 있거나, `edits`가 배열이 아니거나, 항목에 문자열이 아닌 값이 섞여 있으면, 해석할 수 있는 부분만 쓰고 나머지는 "JSON이 아님"이나 버려진 교체로 처리해야 하며 예외가 화면까지 올라가지 않아야 한다. (Task 3)
4. 되돌리기를 누르기 전에 선생님이 교체된 글자를 고쳤거나, 다른 교체의 `find`가 앞 교체의 `replace` 안에 있었다면, 되돌리기는 아직 남아 있는 `replace`만 `find`로 되돌리고 그 밖의 글자는 건드리지 않아야 한다. 남은 `replace`가 없으면 그 교체는 목록에서 사라진다. (Task 3, Task 9)
5. `navigator.gpu`가 없거나, `requestAdapter()`가 `null`을 돌려주거나 예외를 던지거나, 어댑터에 `shader-f16`이 없거나, 내려받은 모델을 불러올 때 장치가 사라지면, 선생님 화면은 오류 없이 치환 초안과 senGPT 연계만으로 동작하고 작성 화면에 자동 교체와 관련된 안내가 나타나지 않아야 한다. (Task 5, Task 7, Task 8)

## 설계 문서 밖에서 정한 사항

설계 문서가 값이나 방식을 정하지 않아 이 계획에서 정한 사항이다. 사용자가 바꾸라고 하면 "바꾸는 곳"만 고치면 된다.

| 영역 | 정한 내용 | 이유 | 바꾸는 곳 |
|---|---|---|---|
| 모델 | 측정 전의 기본 모델은 `gemma3-1b-it-q4f16_1-MLC`이고, 자동 교체의 기본값(`defaultOn`)은 `false` | 측정 전에는 통과 기준을 충족한다는 근거가 없다. 설계 문서는 세 후보가 모두 기준에 못 미치면 "꺼짐"으로 배포하라고 한다. 가장 가벼운 후보가 교무실 PC에 올라갈 가능성이 가장 높다 | `GENERATOR.modelId`, `GENERATOR.defaultOn` |
| 모델 | 모델 기록은 WebLLM의 `prebuiltAppConfig`에서 후보 3개만 골라 쓰고, 가중치 주소의 `https://huggingface.co/`와 실행 파일 주소의 `https://raw.githubusercontent.com/`을 설정 상수로 바꿔 끼움 | 설계 문서 13절은 모델 저장소의 주소를 설정 상수로 두라고 한다. 기록 전체를 직접 쓰면 WebLLM을 올릴 때 실행 파일 버전이 어긋난다 | `GENERATOR.weightsHost`, `GENERATOR.libHost`, `modelAppConfig` |
| 모델 | 생성 옵션은 `temperature: 0`, `seed: 0`, `max_tokens: 512`, `response_format: { type: "json_object", schema }`이며, `Qwen3`으로 시작하는 모델에는 `extra_body: { enable_thinking: false }`를 붙임 | 같은 초안에 같은 결과가 나와야 측정을 비교할 수 있다. Qwen3의 생각 단계는 시간만 늘리고 JSON 출력을 방해한다 | `generationRequest` |
| 검증 | 교체 건수의 상한은 8건, `replace`의 길이 상한은 40자 | 주제 표현의 교체는 한 기안에 몇 군데뿐이다. 상한을 넘는 출력은 문장을 다시 쓰려는 신호로 본다 | `GENERATOR.maxEdits`, `GENERATOR.maxReplaceChars` |
| 검증 | 서식 표지는 줄 앞이나 공백 뒤의 `1.`·`가.`·`1)`·`가)`, 괄호 번호 `(1)`·`(가)`, 그리고 `끝.`으로 판정. 번호 글자는 `가나다라마바사아자차카타파하`만 인정 | 설계 문서의 예("1.", "가.", "끝.")와 공문에서 흔한 번호 형식을 함께 막는다. "합니다."처럼 글자 뒤에 붙은 `다.`는 표지가 아니다 | `FORMAT_MARKER` |
| 검증 | 목록에서 8번째 뒤의 교체는 검사하지 않고 버림 | 설계 문서의 "넘는 부분은 버립니다"를 목록의 순서로 적용한다 | `applyEdits` |
| 검증 | 같은 출력 안의 교체는 앞에서부터 차례로 적용하고, 앞 교체를 적용한 뒤에 `find`가 사라진 교체는 `not-found`로 버림. `find`와 `replace`가 같은 교체와 같은 `find`를 두 번 쓴 교체도 버림 | 겹치는 교체의 결과를 순서로만 정하면 결과를 예측할 수 있다 | `applyEdits` |
| 검증 | 모델의 교체에는 조사를 다시 맞추지 않음 | `find`와 `replace`는 모델이 고른 글자 그대로이다. 조사 보정은 치환 초안(9.1절)의 규칙이다 | `applyEdits` |
| 실행 | 기본 서식으로 만든 초안에는 자동 교체를 실행하지 않음 | 기본 서식의 주제는 자리 표시 값(`○○ 행사`)이고, 남아 있는 과거 주제가 없다 | `autoReplaceTopic` |
| 실행 | [초안 만들기]를 누른 순간에 엔진이 준비되어 있을 때만 실행하고, 기다렸다가 실행하지 않음. 엔진을 불러오는 중이면 초안 아래에 "초안 보조 모델을 준비하는 중입니다"만 표시 | 선생님이 초안을 고치기 시작한 뒤에 교체가 끼어들면 혼란스럽다 | `useWriteSession` |
| 실행 | 한 번의 실행이 30초(`GENERATOR.timeLimitMs`)를 넘으면 생성을 중지하고 "자동으로 바꿀 표현을 찾지 못했습니다"를 표시 | 설계 문서의 사례당 시간 상한(30초)을 화면에도 적용한다. 느린 PC에서 끝없이 기다리지 않게 한다 | `GENERATOR.timeLimitMs` |
| 실행 | [중지]를 누르면 "자동 교체를 중지했습니다"를 표시하고, 적용된 교체는 0건 | 중지한 뒤에 일부만 적용되면 선생님이 결과를 예측할 수 없다 | `stopAuto` |
| 표시 | 자동 교체의 강조는 초안의 현재 글자에서 적용된 `replace`를 다시 찾아서 그림(적용한 글자 단위 안에서만). 요약("미입력 1곳 · 과거 값 0곳")의 건수에는 넣지 않음 | 9.2절의 원칙(위치를 저장하지 않고 글자를 다시 검사)과 같은 방식이다. 자동 교체는 확인할 문제가 아니다 | `review`, `autoFindings` |
| 표시 | 자동 교체의 색은 파란색 계열(`--color-auto-bg: #dbeafe`, `--color-auto-text: #1e3a8a`) | 노란색(미입력)과 주황색(과거 값)과 구분된다 | `tokens.css` |
| 사양 | `q4f16`이 들어간 모델은 어댑터에 `shader-f16`이 있어야 하고, 모든 모델은 어댑터의 `maxStorageBufferBindingSize`가 128MiB, `maxBufferSize`가 256MiB 이상이어야 함 | WebLLM `0.2.89`가 엔진을 만들 때 요구하는 최소값이다(`lib/index.js`의 장치 요청 부분). 내려받기 전에 걸러야 수백 MB를 헛되이 받지 않는다 | `probeGpu` |
| 사양 | 속도는 고정된 짧은 요청(`max_tokens: 32`)의 응답에 들어 있는 `usage.extra.decode_tokens_per_s`로 재고, 기준값은 초당 4토큰 | 교체 목록 JSON은 100토큰 안팎이므로, 초당 4토큰이면 생성만 25초가 걸려 30초 상한에 닿는다. 기준값은 시범 운영에서 보정한다(9.5절) | `GENERATOR.minDecodeTokensPerSec`, `measureSpeed` |
| 사양 | 내려받았지만 속도를 아직 재지 않은 상태는 "준비됨"으로 보고, 엔진을 처음 불러온 직후에 속도를 재서 저장 | `#/eval`에서 먼저 내려받은 경우에도 설정 화면에서 다시 내려받지 않게 한다 | `decideStatus`, `useGenerator` |
| 사양 | 설정 화면에는 "사용할 수 없음" 상태에서도 한 줄 안내와 [사양 다시 검사]를 표시하고, 작성 화면에는 아무것도 표시하지 않음 | 9.5절은 작성 화면의 동작을 정한다. 설정 화면에 아무것도 없으면 관리자가 PC의 상태를 확인할 방법이 없다 | `GeneratorCard` |
| 저장 | 사양 검사 결과, 자동 교체 사용 여부(선생님이 고르지 않았으면 `null`), 내려받기 제안 여부를 `settings` 저장소의 `generator` 키 하나에 보관 | 1부의 `settings` 저장소를 그대로 쓰므로 데이터베이스 버전을 올리지 않아도 된다 | `generatorSettings.ts` |
| 저장 | 모델을 내려받았는지는 저장하지 않고 WebLLM의 `hasModelInCache`로 매번 확인 | 선생님이 브라우저 캐시만 지운 경우에도 상태가 어긋나지 않는다 | `useGenerator` |
| 사용 기록 | 자동 교체를 실행한 초안의 `draft` 사건은 교체가 끝나거나 중지되거나 실패한 뒤에 기록하고, 결과가 오기 전에 새 초안을 만들면 `autoApplied: 0, autoDiscarded: 0`으로 기록 | 11절의 사건 하나에 적용 건수와 버려진 건수를 함께 남기기 위해서이다 | `useWriteSession` |
| 측정 | 측정 사례는 `fixtures/eval/cases.json`에 두고 화면 묶음에 포함하며, 기안은 `#/eval`에서 고른 가상 데이터 파일에서 읽음. 데이터 파일은 메모리에만 두고 선생님용 저장소에 넣지 않음 | 사례에는 요청 문장과 문서 id만 있고 기안 내용이 없다. 측정 때문에 선생님용 데이터가 바뀌면 안 된다 | `EvalApp` |
| 측정 | 과거 주제 표현의 잔류 건수는 사례마다 사람이 적어 둔 `oldTerms`가 초안에 나타나는 횟수의 합이고, 학년도는 2026으로 고정 | 무엇이 "과거 주제 표현"인지는 사람이 정해야 한다. 학년도가 바뀌면 측정을 되풀이할 수 없다 | `countTerms`, `EVAL_SCHOOL_YEAR` |
| 측정 | 잘못 바뀐 표현은 적용된 교체마다 [잘못 바뀜] 확인란으로 표시하고, 결과는 `gian-eval-<모델 id>-<날짜>.json`으로 내려받음 | 12절이 사람의 표시를 요구한다. 측정 결과를 문서로 남기려면 파일이 필요하다 | `EvalApp` |
| 측정 | `#/eval`은 선생님 화면과 관리자 화면 어디에서도 연결하지 않고, README에만 적음 | 개발자가 쓰는 화면이다 | `useHashRoute`, README |

## 전체 흐름

```mermaid
flowchart TD
  open["선생님 화면을 엶 #/"] --> probe{"WebGPU 어댑터, shader-f16, 버퍼 한도를 갖추었는가?"}
  probe -- 아니요 --> off["사용할 수 없음: 작성 화면에 자동 교체 안내 없음"]
  probe -- 예 --> cached{"hasModelInCache"}
  cached -- 아니요 --> offer["처음 한 번 내려받기 제안, 설정 화면의 모델 내려받기"]
  offer -->|"내려받기"| speed["엔진을 불러와 속도 측정"]
  cached -- 예 --> speed
  speed --> fast{"decode_tokens_per_s가 기준값 이상인가?"}
  fast -- 예 --> ready["준비됨: 기본값은 GENERATOR.defaultOn"]
  fast -- 아니요 --> slow["느림: 기본값 꺼짐, 설정에서 켤 수 있음"]
  ready --> draft["초안 만들기: 치환 초안을 즉시 표시"]
  slow --> draft
  draft --> cond{"자동 교체가 켜져 있고, 엔진이 준비되었고, 주제가 바뀌었는가?"}
  cond -- 아니요 --> keep["치환 초안 그대로"]
  cond -- 예 --> run["모델이 교체 목록 JSON을 제안 (30초 상한, 중지 가능)"]
  run --> check["core/edits가 검증"]
  check --> apply["통과한 교체만 적용, 파란색 강조, 건별 되돌리기"]
  check -->|"통과한 교체 없음"| none["자동으로 바꿀 표현을 찾지 못했습니다"]
```

## File Structure

```
package.json, package-lock.json      (수정) @mlc-ai/web-llm 0.2.89
vite.config.ts                       (수정) CSP connect-src에 raw.githubusercontent.com
src/config.ts                        (수정) GENERATOR 상수
src/core/edits.ts                    교체 목록의 해석, 검증, 적용, 되돌리기, 자동 교체 강조, 실행 조건
src/core/prompt.ts                   (수정) buildEditMessages: 브라우저 모델용 문장
src/core/review.ts, segments.ts      (수정) "auto" 종류
src/core/usage.ts                    (수정) 주석
src/core/evalMetrics.ts              측정 사례의 초안, 잔류 건수, 통과 판정
src/ml/workerFromAsset.ts            CSP를 물려받는 blob 모듈 Worker (embedderClient에서 옮김)
src/ml/capability.ts                 probeGpu, decideStatus
src/ml/generatorCore.ts              modelAppConfig, needsShaderF16, generationRequest
src/ml/generator.worker.ts           WebWorkerMLCEngineHandler
src/ml/generatorClient.ts            엔진 불러오기, 속도 측정, 교체 제안, 중지
src/storage/generatorSettings.ts     settings 저장소의 generator 키
src/ui/components/Highlight.*        (수정) "auto" 종류
src/ui/tokens.css                    (수정) --color-auto-*
src/ui/teacher/useGenerator.ts       사양 검사, 캐시 확인, 내려받기, 사용 여부
src/ui/teacher/GeneratorCard.tsx     설정 화면의 "초안 자동 교체" 카드
src/ui/teacher/GeneratorOffer.tsx    작성 화면 위의 내려받기 제안(7.1절 4단계)
src/ui/teacher/useWriteSession.ts    (수정) 자동 교체 실행, 중지, 되돌리기, 사용 기록
src/ui/teacher/DraftCard.tsx, DraftEditor.tsx, WriteScreen.tsx, SettingsScreen.tsx (수정)
src/App.tsx, src/main.tsx, src/ui/useHashRoute.ts (수정) 생성기 전달, #/eval
src/ui/eval/EvalApp.tsx, EvalTable.tsx, useEvalRun.ts   품질 측정 화면
fixtures/eval/cases.json             측정 사례 20건 이상
docs/browser-model-comparison.md     후보 모델 측정 결과
```

시험 파일은 대상 파일의 옆에 `*.test.ts(x)`로 둔다. DOM이 필요한 시험 파일의 첫 줄에는 `// @vitest-environment jsdom`을 적는다(1부와 같음). WebLLM과 WebGPU는 시험에서 실제로 실행하지 않고, 주입한 가짜 객체로 대신한다.

---

### Task 1: 교무실 PC의 WebGPU 확인 (사용자 작업)

설계 문서 16절의 미확정 사항이다. 결과와 관계없이 이후의 Task는 그대로 진행하며(WebGPU가 없어도 1부의 동작이 유지되는 설계), 결과는 `#/eval`을 어느 PC에서 돌릴지와 기본값의 결정에 쓰인다.

**Files:**
- Modify: `docs/superpowers/specs/2026-11-25-gian-helper-design.md` (3절, 16절)

- [ ] **Step 1: 사용자에게 확인 방법을 안내한다.** LG gram 15U590의 Chrome(가능하면 Edge도)에서 주소창에 `chrome://gpu`를 열고 아래 네 가지를 알려 달라고 요청한다.
  1. "Graphics Feature Status"의 `WebGPU` 줄의 값(예: `Hardware accelerated`)
  2. "WebGPU Info" 절의 어댑터 설명(예: `Intel(R) UHD Graphics 620`)
  3. 같은 절의 기능 목록에 `shader-f16`이 있는지
  4. 같은 절의 한도 중 `maxStorageBufferBindingSize`와 `maxBufferSize`의 값
- [ ] **Step 2: 결과를 설계 문서에 반영한다.** 3절의 "이 PC에서 WebGPU를 사용할 수 있는지는 아직 확인하지 않았습니다"를 확인한 날짜와 결과로 바꾸고, 16절의 "교무실 PC의 WebGPU 지원 여부" 줄에 결과를 적는다. `shader-f16`이 없으면 세 후보(모두 `q4f16`)를 그 PC에서 쓸 수 없다는 점과, `q4f32` 변형(`gemma3-1b-it-q4f32_1-MLC`는 WebLLM 목록에 없고 `Qwen3-0.6B-q4f32_1-MLC`, `Qwen3-1.7B-q4f32_1-MLC`, `Qwen3.5-0.8B-q4f32_1-MLC`, `Qwen3.5-2B-q4f32_1-MLC`가 있음)을 후보에 더할지 사용자에게 묻는 문장을 함께 적는다. 사용자가 아직 확인하지 못했다고 하면 이 Step은 건너뛰고 Task 12의 Step 5에서 다시 묻는다(사용자는 2026-12-05 이후에 확인할 수 있다고 했다).
- [ ] **Step 3: Commit** `docs(spec): 가장 낮은 사양의 교무실 PC에서 확인한 WebGPU 지원 여부 반영`

---

### Task 2: 의존성, 설정 상수, CSP, 모델 기록

**Files:**
- Modify: `package.json`, `package-lock.json`, `vite.config.ts`, `src/config.ts`, `src/config.test.ts`
- Create: `src/ml/generatorCore.ts`, `src/ml/generatorCore.test.ts`

**Interfaces:**
- Produces:

```ts
// src/config.ts
export const GENERATOR = {
  modelId: "gemma3-1b-it-q4f16_1-MLC",
  candidates: ["gemma3-1b-it-q4f16_1-MLC", "Qwen3-1.7B-q4f16_1-MLC", "Qwen3.5-2B-q4f16_1-MLC"],
  downloadMB: { /* 후보마다 Step 1에서 잰 값 */ } as Record<string, number>,
  defaultOn: false,
  weightsHost: "https://huggingface.co/",
  libHost: "https://raw.githubusercontent.com/",
  maxEdits: 8, maxReplaceChars: 40, maxTokens: 512,
  timeLimitMs: 30_000, minDecodeTokensPerSec: 4,
} as const;

// src/ml/generatorCore.ts (WebLLM의 타입만 import type으로 쓴다)
export function modelAppConfig(prebuilt: AppConfig, ids: readonly string[], hosts: { weightsHost: string; libHost: string }): AppConfig;
export function needsShaderF16(modelId: string): boolean; // /q\d+f16/
export function generationRequest(modelId: string, messages: ChatMessages, maxTokens: number): ChatCompletionRequestNonStreaming;
export interface ChatMessages { system: string; user: string }
```

- [ ] **Step 1: 내려받기 용량을 잰다.** 후보마다 `curl -s "https://huggingface.co/api/models/mlc-ai/<id>/tree/main"`의 `size`를 모두 더하고, `prebuiltAppConfig`의 `model_lib` 주소에 `curl -sI`로 `content-length`를 확인해 더한 뒤 MB(1,000,000바이트) 단위로 올림하여 `downloadMB`에 적는다. 잰 날짜를 상수 옆 주석에 남긴다.
- [ ] **Step 2: 실패하는 시험 작성**

```ts
// src/ml/generatorCore.test.ts
import { prebuiltAppConfig } from "@mlc-ai/web-llm";
it("후보 3개만 남기고 주소의 앞부분을 바꾼다", () => {
  const c = modelAppConfig(prebuiltAppConfig, GENERATOR.candidates, { weightsHost: "https://mirror.test/", libHost: "https://libs.test/" });
  expect(c.model_list.map((m) => m.model_id)).toEqual([...GENERATOR.candidates]);
  expect(c.model_list[0].model).toBe("https://mirror.test/mlc-ai/gemma3-1b-it-q4f16_1-MLC");
  expect(c.model_list[0].model_lib.startsWith("https://libs.test/mlc-ai/binary-mlc-llm-libs/")).toBe(true);
});
it("목록에 없는 id는 RangeError", () => expect(() => modelAppConfig(prebuiltAppConfig, ["없는-모델"], GENERATOR)).toThrow(RangeError));
it("q4f16만 shader-f16이 필요하다", () => {
  expect(needsShaderF16("gemma3-1b-it-q4f16_1-MLC")).toBe(true);
  expect(needsShaderF16("Qwen3-1.7B-q4f32_1-MLC")).toBe(false);
});
it("Qwen3 계열에만 생각 단계를 끈다", () => {
  const m = { system: "s", user: "u" };
  expect(generationRequest("Qwen3-1.7B-q4f16_1-MLC", m, 512).extra_body).toEqual({ enable_thinking: false });
  expect(generationRequest("gemma3-1b-it-q4f16_1-MLC", m, 512).extra_body).toBeUndefined();
  expect(generationRequest("gemma3-1b-it-q4f16_1-MLC", m, 512)).toMatchObject({
    temperature: 0, seed: 0, max_tokens: 512, stream: false,
    response_format: { type: "json_object", schema: EDITS_JSON_SCHEMA },
    messages: [{ role: "system", content: "s" }, { role: "user", content: "u" }],
  });
});
// src/config.test.ts에 추가
it("기본 모델은 후보 가운데 하나이고 용량을 알고 있다", () => {
  expect(GENERATOR.candidates).toContain(GENERATOR.modelId);
  for (const id of GENERATOR.candidates) expect(GENERATOR.downloadMB[id]).toBeGreaterThan(0);
});
```

이 시험은 Node 환경에서 `@mlc-ai/web-llm`을 import한다. 모듈을 불러오는 단계에서 브라우저 전역 객체가 없어 실패하면 파일의 첫 줄에 `// @vitest-environment jsdom`을 적고, 그래도 실패하면 `prebuiltAppConfig` 대신 0.2.89의 `lib/index.js`에서 세 후보의 기록을 그대로 옮긴 시험용 `AppConfig`를 쓰고, 실제 목록에 후보가 모두 있는지는 Task 6 Step 4의 빌드 확인에서 `grep -c` 로 확인한다. 어느 쪽을 택했는지 커밋 메시지 본문에 적는다.

`EDITS_JSON_SCHEMA`는 Task 3의 파일에 두지만, 이 Task에서 `src/core/edits.ts`를 만들고 아래 상수만 먼저 넣는다.

```ts
export const EDITS_JSON_SCHEMA = JSON.stringify({
  type: "object", additionalProperties: false, required: ["edits"],
  properties: { edits: { type: "array", items: { type: "object", additionalProperties: false, required: ["find", "replace"],
    properties: { find: { type: "string" }, replace: { type: "string" } } } } },
});
```

- [ ] **Step 3:** 실패 확인. **Step 4:** `npm install --save-exact @mlc-ai/web-llm@0.2.89`, 위 상수와 함수를 구현하고, `vite.config.ts`의 `connect-src`를 Global Constraints의 값으로 바꾼다. `modelAppConfig`는 각 기록을 복사하여 `model`과 `model_lib`의 앞부분(`https://huggingface.co/`, `https://raw.githubusercontent.com/`)만 바꾸고 `ids`의 순서로 돌려준다. **Step 5:** `npm test && npx tsc --noEmit` → PASS
- [ ] **Step 6: Commit** `build(ml): WebLLM 0.2.89 추가와 초안 보조 모델의 설정 상수, 모델 저장소 주소 허용`

---

### Task 3: 교체 목록의 해석, 검증, 적용, 되돌리기

**Files:**
- Modify: `src/core/edits.ts` (Task 2에서 만든 파일)
- Create: `src/core/edits.test.ts`

**Interfaces:**
- Consumes: `getUnitText`, `setUnitText`, `listUnits`, `unitKey`, `parseUnitKey`(units.ts), `MISSING`, `MASK_TOKENS`(types.ts), `GENERATOR.maxEdits`, `GENERATOR.maxReplaceChars`, `SubstituteResult`(substitute.ts).
- Produces:

```ts
export interface ProposedEdit { find: string; replace: string }
export type DiscardReason = "not-found" | "protected" | "newline" | "too-long" | "format-marker" | "no-change" | "duplicate" | "over-limit";
export interface AppliedEdit { id: number; find: string; replace: string; units: string[] } // units: unitKey 목록
export interface EditOutcome { draft: Draft; applied: AppliedEdit[]; discarded: { edit: ProposedEdit; reason: DiscardReason }[] }
/** null이면 JSON으로 해석되지 않음. 문자열 쌍이 아닌 항목은 빼고 돌려준다(빠진 수는 invalid). */
export function parseEdits(raw: string): { edits: ProposedEdit[]; invalid: number } | null;
export function applyEdits(draft: Draft, edits: ProposedEdit[], protectedTexts: string[], limits?: { maxEdits: number; maxReplaceChars: number }): EditOutcome;
/** edit.units 안에 남아 있는 replace만 find로 되돌린다. 남은 것이 없으면 draft를 그대로 돌려준다. */
export function revertEdit(draft: Draft, edit: AppliedEdit): Draft;
/** 지금 초안에 replace가 하나라도 남아 있는 교체만 돌려준다. */
export function liveEdits(draft: Draft, applied: AppliedEdit[]): AppliedEdit[];
export function autoReplaceTopic(a: { fromTemplate: boolean; hasSubjectField: boolean; subjectConfirmed: boolean; result: SubstituteResult; request: string; sourceTitle: string }): { oldSubject: string; newSubject: string } | null;
```

- [ ] **Step 1: 실패하는 시험 작성.** 초안은 시험 안에서 만든다: 제목 `2026학년도 코딩 캠프 운영 계획`, 문단 `해커톤 참가 학생은 [확인 필요]까지 신청합니다.`, 문단 `  가. 장소: AI 융합교실`, 문단 `붙임  운영 계획서 1부.  끝.`, 표 `[[항목, 금액], [해커톤 간식비, 200,000원]]`.

```ts
it("울타리와 생각 단계를 벗기고, 문자열 쌍만 쓴다", () => {
  expect(parseEdits('```json\n{"edits":[{"find":"a","replace":"b"}]}\n```')).toEqual({ edits: [{ find: "a", replace: "b" }], invalid: 0 });
  expect(parseEdits('<think>음</think>{"edits":[{"find":"a","replace":"b"},{"find":1}]}')).toEqual({ edits: [{ find: "a", replace: "b" }], invalid: 1 });
  expect(parseEdits("교체할 것이 없습니다")).toBeNull();
  expect(parseEdits('{"edits":"a"}')).toBeNull();
});
it("모든 글자 단위에 적용하고 표의 구조는 그대로 둔다", () => {
  const out = applyEdits(draft, [{ find: "해커톤", replace: "코딩 캠프" }], []);
  expect(getUnitText(out.draft, { in: "body", block: 0 })).toBe("코딩 캠프 참가 학생은 [확인 필요]까지 신청합니다.");
  expect(getUnitText(out.draft, { in: "body", block: 3, cell: [1, 0] })).toBe("코딩 캠프 간식비");
  expect(out.applied).toEqual([{ id: 1, find: "해커톤", replace: "코딩 캠프", units: ["b0", "b3:1:0"] }]);
  expect((out.draft.body[3] as TableBlock).rows.map((r) => r.length)).toEqual([2, 2]);
});
it.each([
  [{ find: "[확인 필요]까지", replace: "다음 주까지" }, "protected"],
  [{ find: "AI 해커톤", replace: "코딩 캠프" }, "protected"],          // protectedTexts의 "겨울 AI 해커톤"과 겹침(아래 초안 변형)
  [{ find: "해커톤 간식비 | 200,000원", replace: "x" }, "not-found"],  // 칸 구분 기호를 넘음
  [{ find: "가. 장소", replace: "나. 장소" }, "format-marker"],
  [{ find: "1부.  끝.", replace: "1부." }, "format-marker"],
  [{ find: "해커톤", replace: "코딩\n캠프" }, "newline"],
  [{ find: "해커톤", replace: "가".repeat(41) }, "too-long"],
  [{ find: "해커톤", replace: "해커톤" }, "no-change"],
  [{ find: "", replace: "x" }, "not-found"],                         // 빈 find는 어디에도 없는 것으로 본다
])("%o은 %s로 버린다", (edit, reason) => { /* applyEdits(...).discarded[0].reason === reason, draft는 그대로 */ });
it("'합니다.'의 '다.'처럼 글자 뒤에 붙은 번호 글자는 서식 표지가 아니다", () => {
  /* find "신청합니다." replace "접수합니다." → applied 1건 */
});
it("상한을 넘는 교체는 버리고, 앞 교체가 없앤 find는 not-found", () => {
  const many = Array.from({ length: 9 }, (_, i) => ({ find: `없음${i}`, replace: "x" }));
  expect(applyEdits(draft, many, []).discarded.filter((d) => d.reason === "over-limit")).toHaveLength(1);
  const chained = applyEdits(draft, [{ find: "해커톤 참가", replace: "캠프 참가" }, { find: "해커톤 참가 학생", replace: "x" }], []);
  expect(chained.discarded).toEqual([{ edit: { find: "해커톤 참가 학생", replace: "x" }, reason: "not-found" }]);
});
it("되돌리기는 남아 있는 replace만 되돌린다", () => {
  const out = applyEdits(draft, [{ find: "해커톤", replace: "코딩 캠프" }], []);
  const edited = setUnitText(out.draft, { in: "body", block: 0 }, "캠프 참가 학생은 [확인 필요]까지 신청합니다.");
  const back = revertEdit(edited, out.applied[0]);
  expect(getUnitText(back, { in: "body", block: 0 })).toBe("캠프 참가 학생은 [확인 필요]까지 신청합니다.");
  expect(getUnitText(back, { in: "body", block: 3, cell: [1, 0] })).toBe("해커톤 간식비");
  expect(liveEdits(back, out.applied)).toEqual([]);
});
it("실행 조건", () => {
  const base = { fromTemplate: false, hasSubjectField: true, subjectConfirmed: true, request: "코딩 캠프 계획", sourceTitle: "2025학년도 AI 해커톤 운영 계획" };
  const changed = { oldSubject: "AI 해커톤", newSubject: "코딩 캠프", subjectChanged: true } as SubstituteResult;
  expect(autoReplaceTopic({ ...base, result: changed })).toEqual({ oldSubject: "AI 해커톤", newSubject: "코딩 캠프" });
  expect(autoReplaceTopic({ ...base, subjectConfirmed: false, result: changed })).toBeNull();
  expect(autoReplaceTopic({ ...base, result: { ...changed, subjectChanged: false } })).toBeNull();
  expect(autoReplaceTopic({ ...base, fromTemplate: true, result: changed })).toBeNull();
  expect(autoReplaceTopic({ ...base, hasSubjectField: false, result: { ...changed, oldSubject: null, newSubject: null, subjectChanged: false } }))
    .toEqual({ oldSubject: "2025학년도 AI 해커톤 운영 계획", newSubject: "코딩 캠프 계획" });
  expect(autoReplaceTopic({ ...base, hasSubjectField: false, request: "  ", result: changed })).toBeNull();
});
```

두 번째 `protected` 사례는 첫 문단을 `겨울 AI 해커톤 참가 학생은 …`으로 바꾼 초안과 `protectedTexts = ["겨울 AI 해커톤"]`으로 시험한다.

- [ ] **Step 2:** 실패 확인
- [ ] **Step 3: 구현.** `parseEdits`는 `<think>…</think>`와 ` ``` ` 울타리를 지운 뒤 첫 `{`부터 마지막 `}`까지를 `JSON.parse`한다. `applyEdits`는 목록에서 `maxEdits`번째 뒤의 항목을 검사하지 않고 `over-limit`으로 버리며(설계 문서: "넘는 부분은 버립니다"), 나머지를 입력 순서대로 검사한다. 검사 순서는 `no-change`·`duplicate` → `newline` → `too-long` → `format-marker`(`find`나 `replace`가 아래 정규식에 걸리면) → `not-found`(빈 글자이거나, 앞 교체까지 적용한 초안의 어느 글자 단위에도 없으면) → `protected`(`find`가 나타나는 위치 하나라도 `MISSING`, `MASK_TOKENS`의 값, `protectedTexts`가 나타나는 위치와 겹치면)이다. 통과한 교체는 `find`가 나타나는 모든 글자 단위에서 모든 위치를 바꾸고, `id`는 1부터 차례로 붙인다. 겹침 판정은 `review.ts`의 `occurrences`와 같은 방식으로 위치를 구해서 한다(필요하면 `occurrences`를 export하여 재사용한다).

```ts
const ITEM = "(?:\\d+|[가나다라마바사아자차카타파하])";
const FORMAT_MARKER = new RegExp(`(^|\\s)${ITEM}[.)](?=\\s|$)|\\(${ITEM}\\)|끝\\.`);
```

- [ ] **Step 4:** `npx vitest run src/core/edits.test.ts` → PASS
- [ ] **Step 5: Commit** `feat(core): 모델이 제안한 교체 목록의 해석과 검증, 적용, 되돌리기`

---

### Task 4: 브라우저 모델용 문장과 자동 교체 강조

**Files:**
- Modify: `src/core/prompt.ts`, `src/core/prompt.test.ts`, `src/core/review.ts`, `src/core/review.test.ts`, `src/core/segments.ts`, `src/core/usage.ts`, `src/ui/components/Highlight.tsx`, `src/ui/components/Highlight.module.css`, `src/ui/tokens.css`, `src/ui/teacher/DraftEditor.tsx`

**Interfaces:**
- Consumes: `ChatMessages`(Task 2), `AppliedEdit`(Task 3).
- Produces:

```ts
// prompt.ts
export function buildEditMessages(a: { request: string; oldSubject: string; newSubject: string; draft: Draft }): ChatMessages;
// review.ts — FindingKind에 "auto"를 더하고, 마지막 인자를 더한다(기본값 [])
export type FindingKind = "missing" | "leftover" | "auto";
export function review(draft: Draft, leftovers: string[], accepted?: string[], staleNumbers?: string[], autoEdits?: AppliedEdit[]): Finding[];
// segments.ts — Range.kind에 "auto"
// summarize는 그대로 missing과 leftover만 센다
```

- [ ] **Step 1: 실패하는 시험 작성**

```ts
it("표는 줄마다 칸을 ' | '로 잇고, 지시와 주제를 담는다", () => {
  const m = buildEditMessages({ request: "코딩 캠프 운영 계획", oldSubject: "AI 해커톤", newSubject: "코딩 캠프",
    draft: { title: "코딩 캠프 운영 계획", body: [{ type: "p", text: "해커톤 참가 학생" }, { type: "table", rows: [[{ text: "항목" }, { text: "금액" }], [{ text: "간식비" }, { text: "200,000원" }]] }] } });
  expect(m.user).toContain("과거 주제: AI 해커톤\n새 주제: 코딩 캠프");
  expect(m.user).toContain("제목: 코딩 캠프 운영 계획\n해커톤 참가 학생\n항목 | 금액\n간식비 | 200,000원");
  expect(m.system).toContain('{"edits":[{"find":');
  expect(m.system).toContain("[확인 필요]");
});
it("자동 교체는 적용한 글자 단위의 replace에만 표시하고, 미입력·과거 값이 겹치면 그쪽을 남긴다", () => {
  const draft = { title: "코딩 캠프 계획", body: [{ type: "p", text: "코딩 캠프 [확인 필요]" }] };
  const f = review(draft, [], [], [], [{ id: 1, find: "해커톤", replace: "코딩 캠프", units: ["b0"] }]);
  expect(f.map((x) => [x.kind, unitKey(x.unit), x.text])).toEqual([["auto", "b0", "코딩 캠프"], ["missing", "b0", "[확인 필요]"]]);
  expect(summarize(f)).toEqual({ missing: 1, leftover: 0 });
});
```

`DraftEditor`는 `Finding`을 그대로 `Range`로 넘기므로, `Highlight`에 `kind="auto"`의 CSS(`.auto { background: var(--color-auto-bg); color: var(--color-auto-text); }`)와 `tokens.css`의 두 색만 더하면 된다. `writeDraft.test.tsx`에 `highlight-auto`가 그려지는 시험은 Task 9에서 더한다.

- [ ] **Step 2:** 실패 확인
- [ ] **Step 3: 구현.** `buildEditMessages`의 system 문장은 아래 내용을 담는다(문장은 구현자가 다듬되 여섯 항목을 모두 담는다): ① 학교 공문의 초안에서 과거 주제와 관련되어 남은 표현만 찾아 새 주제에 맞게 바꾸는 역할, ② 문장을 새로 쓰거나 구조를 바꾸지 않음, ③ `find`는 초안에 글자 그대로 있는 짧은 표현이고 한 줄을 넘지 않음, ④ 항목 번호와 `끝.`을 건드리지 않음, ⑤ `[확인 필요]`, `○○○`, `[전화번호]` 같은 표지와 날짜·금액·인원은 건드리지 않음, ⑥ 출력 형식 `{"edits":[{"find":"…","replace":"…"}]}`, 바꿀 것이 없으면 `{"edits":[]}`. user 문장은 `작성하려는 기안: ${request}`, `과거 주제: …`, `새 주제: …`, 빈 줄, `초안`, `제목: …`, 본문 줄(문단은 그대로, 표는 줄마다 칸을 ` | `로 이음)이다. `review`는 `autoEdits`마다 `edit.units`에 든 글자 단위에서 `replace`가 나타나는 위치를 `auto` 후보로 만들고, `missing`·`leftover`를 먼저 넣은 뒤 겹치지 않는 `auto`만 더한다. `usage.ts`의 "Before part 3" 주석을 "자동 교체를 실행하지 않은 초안은 0"으로 고친다.
- [ ] **Step 4:** `npm test && npx tsc --noEmit` → PASS
- [ ] **Step 5: Commit** `feat(core): 브라우저 모델용 문장과 자동 교체 강조`

---

### Task 5: PC 사양 검사

**Files:**
- Create: `src/ml/capability.ts`, `src/ml/capability.test.ts`

**Interfaces:**
- Consumes: `needsShaderF16`(Task 2).
- Produces:

```ts
export type ProbeFailure = "no-webgpu" | "no-adapter" | "no-shader-f16" | "small-limits";
export type GpuProbe = { ok: true; adapter: string } | { ok: false; reason: ProbeFailure };
export async function probeGpu(gpu: GPU | undefined, modelId: string): Promise<GpuProbe>;
export type CapabilityStatus = "unavailable" | "not-downloaded" | "ready" | "slow";
export interface Capability { status: CapabilityStatus; modelId: string; checkedAt: string; reason?: ProbeFailure | "load-failed"; adapter?: string; decodeTokensPerSec?: number }
export function decideStatus(probe: GpuProbe, cached: boolean, decodeTokensPerSec: number | undefined, minDecodeTokensPerSec: number): CapabilityStatus;
```

- [ ] **Step 1: 실패하는 시험 작성** (가짜 `GPU`: `{ requestAdapter: async () => ({ features: new Set([...]), limits: {...}, info: { description: "Intel(R) UHD Graphics 620", vendor: "intel" } }) }`)

```ts
const big = { maxStorageBufferBindingSize: 2 ** 30, maxBufferSize: 2 ** 30 };
it.each([
  [undefined, "no-webgpu"],
  [{ requestAdapter: async () => null }, "no-adapter"],
  [{ requestAdapter: async () => { throw new Error("x"); } }, "no-adapter"],
  [gpuWith([], big), "no-shader-f16"],
  [gpuWith(["shader-f16"], { maxStorageBufferBindingSize: 2 ** 26, maxBufferSize: 2 ** 30 }), "small-limits"],
])("%#: %s", async (gpu, reason) => expect(await probeGpu(gpu as GPU | undefined, "gemma3-1b-it-q4f16_1-MLC")).toEqual({ ok: false, reason }));
it("통과하면 어댑터 설명을 돌려주고, q4f32는 shader-f16을 묻지 않는다", async () => {
  expect(await probeGpu(gpuWith(["shader-f16"], big), "gemma3-1b-it-q4f16_1-MLC")).toEqual({ ok: true, adapter: "Intel(R) UHD Graphics 620" });
  expect((await probeGpu(gpuWith([], big), "Qwen3-1.7B-q4f32_1-MLC")).ok).toBe(true);
});
it("상태 판정", () => {
  const ok = { ok: true, adapter: "a" } as const;
  expect(decideStatus({ ok: false, reason: "no-adapter" }, true, 10, 4)).toBe("unavailable");
  expect(decideStatus(ok, false, undefined, 4)).toBe("not-downloaded");
  expect(decideStatus(ok, true, undefined, 4)).toBe("ready");
  expect(decideStatus(ok, true, 4, 4)).toBe("ready");
  expect(decideStatus(ok, true, 3.9, 4)).toBe("slow");
});
```

- [ ] **Step 2:** 실패 확인. **Step 3:** 구현(한도는 128MiB `2 ** 27`, 256MiB `2 ** 28`; 어댑터 설명은 `info.description`이 비면 `info.vendor`). **Step 4:** `npx vitest run src/ml/capability.test.ts` → PASS
- [ ] **Step 5: Commit** `feat(ml): WebGPU 어댑터와 기능, 한도를 확인하는 PC 사양 검사`

---

### Task 6: 초안 보조 모델의 Worker와 클라이언트

**Files:**
- Create: `src/ml/workerFromAsset.ts`, `src/ml/generator.worker.ts`, `src/ml/generatorClient.ts`, `src/ml/generatorClient.test.ts`
- Modify: `src/ml/embedderClient.ts` (blob Worker 생성 코드를 `workerFromAsset`으로 옮김)

**Interfaces:**
- Consumes: `modelAppConfig`, `generationRequest`, `ChatMessages`(Task 2), `GENERATOR`.
- Produces:

```ts
// workerFromAsset.ts — embedderClient의 defaultMakeWorker 본문을 그대로 옮긴 함수(주석 포함)
export function workerFromAsset(assetUrl: string): Worker;

// generatorClient.ts
export type GeneratorStatus = "idle" | "loading" | "ready" | "failed";
export interface GeneratorState { status: GeneratorStatus; progress: number; text: string } // progress 0~1, WebLLM의 InitProgressReport
export interface GeneratorClient {
  readonly modelId: string;
  getState(): GeneratorState; subscribe(fn: (s: GeneratorState) => void): () => void;
  isCached(): Promise<boolean>;            // hasModelInCache(modelId, appConfig), 실패하면 false
  load(): void;                            // idle|failed일 때만: loading → ready|failed (필요하면 내려받음)
  measureSpeed(): Promise<number>;         // decode_tokens_per_s
  proposeEdits(messages: ChatMessages): Promise<string>; // 응답 글자. 시간 초과면 Error("timeout"), 중지면 Error("interrupted")
  interrupt(): void;
  unload(): Promise<void>;                 // 엔진을 내리고 Worker를 끝내며 상태를 idle로
}
export interface WebLLMModule { CreateWebWorkerMLCEngine: typeof CreateWebWorkerMLCEngine; hasModelInCache: typeof hasModelInCache; prebuiltAppConfig: AppConfig }
export function createGeneratorClient(modelId: string, deps?: {
  loadWebLLM?: () => Promise<WebLLMModule>;   // 기본값: () => import("@mlc-ai/web-llm")
  makeWorker?: () => Worker;                  // 기본값: workerFromAsset(generator.worker.ts?worker&url)
  timeLimitMs?: number;                       // 기본값: GENERATOR.timeLimitMs
}): GeneratorClient;
```

- [ ] **Step 1: 실패하는 시험 작성.** 가짜 `WebLLMModule`의 `CreateWebWorkerMLCEngine(worker, id, { appConfig, initProgressCallback })`는 `initProgressCallback({ progress: 0.5, text: "…", timeElapsed: 1 })`를 부른 뒤 가짜 엔진을 돌려준다. 가짜 엔진의 `chat.completions.create`는 시험마다 정한 응답이나 끝나지 않는 Promise를 돌려준다.

```ts
it("불러오는 동안 진행률을 알리고 준비되면 ready", async () => {
  const c = createGeneratorClient("gemma3-1b-it-q4f16_1-MLC", { loadWebLLM, makeWorker: () => fakeWorker });
  const seen: GeneratorState[] = []; c.subscribe((s) => seen.push(s));
  c.load();
  await vi.waitFor(() => expect(c.getState().status).toBe("ready"));
  expect(seen.map((s) => s.status)).toEqual(["loading", "loading", "ready"]);
  expect(seen[1].progress).toBe(0.5);
  expect(create).toHaveBeenCalledWith(fakeWorker, "gemma3-1b-it-q4f16_1-MLC", expect.objectContaining({ appConfig: expect.objectContaining({ model_list: expect.any(Array) }) }));
});
it("엔진을 만들다 실패하면 failed이고, 다시 load할 수 있다", async () => { /* create가 한 번 reject → failed → load() → ready */ });
it("교체 제안은 generationRequest를 보내고 응답 글자를 돌려준다", async () => {
  respond({ choices: [{ message: { content: '{"edits":[]}' } }] });
  expect(await c.proposeEdits({ system: "s", user: "u" })).toBe('{"edits":[]}');
  expect(engine.chat.completions.create).toHaveBeenCalledWith(generationRequest("gemma3-1b-it-q4f16_1-MLC", { system: "s", user: "u" }, 512));
});
it("시간을 넘기면 생성을 중지하고 timeout", async () => {
  vi.useFakeTimers(); hang();
  const p = c.proposeEdits({ system: "s", user: "u" });
  vi.advanceTimersByTime(30_000);
  await expect(p).rejects.toThrow("timeout");
  expect(engine.interruptGenerate).toHaveBeenCalled();
});
it("interrupt하면 interrupted", async () => { /* hang → p → c.interrupt() → rejects "interrupted" */ });
it("속도는 usage.extra.decode_tokens_per_s", async () => {
  respond({ choices: [{ message: { content: "안녕" } }], usage: { extra: { decode_tokens_per_s: 7.5 } } });
  expect(await c.measureSpeed()).toBe(7.5);
});
it("준비되지 않았으면 proposeEdits는 not-ready로 거절", async () => { /* idle 상태 */ });
it("isCached는 hasModelInCache가 던지면 false", async () => { /* ... */ });
```

- [ ] **Step 2:** 실패 확인
- [ ] **Step 3: 구현.** `generator.worker.ts`는 `const handler = new WebWorkerMLCEngineHandler(); self.onmessage = (e) => handler.onmessage(e);` 세 줄이다. 클라이언트는 `load()`가 처음 불릴 때 `loadWebLLM()`을 한 번만 부르고, `appConfig = modelAppConfig(prebuiltAppConfig, [modelId], GENERATOR)`로 엔진을 만든다. 엔진 생성이 실패하면 Worker를 끝내고 `failed`로 둔다. `measureSpeed`는 `generationRequest`와 같은 옵션에서 `response_format`을 빼고 `max_tokens: 32`, 사용자 문장 `"학교 공문의 첫 문장을 한 줄로 써 주세요."`로 요청한다. `embedderClient.ts`의 `defaultMakeWorker`는 `() => workerFromAsset(workerAssetUrl)`로 바꾼다(동작 변화 없음).
- [ ] **Step 4:** `npm test && npx tsc --noEmit` → PASS. `npm run build` 뒤에 `ls dist/assets`로 WebLLM이 `index-*.js`(첫 묶음)가 아니라 따로 나뉜 묶음과 Worker 묶음에만 들어 있는지 확인한다(`grep -l "WebWorkerMLCEngineHandler" dist/assets/*.js`가 첫 묶음을 가리키지 않아야 한다).
- [ ] **Step 5: Commit** `feat(ml): Web Worker에서 실행하는 초안 보조 모델의 클라이언트`

---

### Task 7: 선생님 화면의 사양 상태와 설정

**Files:**
- Create: `src/storage/generatorSettings.ts`, `src/storage/generatorSettings.test.ts`, `src/ui/teacher/useGenerator.ts`, `src/ui/teacher/useGenerator.test.tsx`

**Interfaces:**
- Consumes: `getSetting`, `setSetting`(teacherDb.ts), `probeGpu`, `decideStatus`, `Capability`(Task 5), `GeneratorClient`, `GeneratorState`(Task 6), `GENERATOR`.
- Produces:

```ts
// generatorSettings.ts (키 "generator")
export interface GeneratorSettings { capability: Capability | null; autoReplace: boolean | null; offered: boolean }
export const DEFAULT_GENERATOR_SETTINGS: GeneratorSettings; // { capability: null, autoReplace: null, offered: false }
export function loadGeneratorSettings(): Promise<GeneratorSettings>; // 저장된 값이 없거나 읽지 못하면 기본값
export function saveGeneratorSettings(patch: Partial<GeneratorSettings>): Promise<void>;

// useGenerator.ts
export interface GeneratorView {
  capability: Capability | null;   // null이면 검사 중
  engine: GeneratorState;
  /** 선생님이 고른 값, 고르지 않았으면 status가 "ready"이고 GENERATOR.defaultOn일 때 true. unavailable·not-downloaded면 항상 false */
  autoReplace: boolean;
  offerPending: boolean;           // status가 not-downloaded이고 offered가 false
  client: GeneratorClient;
  recheck(): void; download(): void; setAutoReplace(on: boolean): void; dismissOffer(): void;
}
/** client가 null이면(화면 시험처럼 생성기를 넘기지 않은 경우) 검사와 저장 없이 unavailable 상태를 돌려준다. */
export function useGenerator(client: GeneratorClient | null, gpu: GPU | undefined = navigator.gpu): GeneratorView;
```

`GeneratorView.client`의 타입은 `GeneratorClient | null`이다. jsdom에는 `navigator.gpu`가 없으므로, 시험에서 `gpu`를 생략하거나 `undefined`를 넘기면 WebGPU가 없는 PC와 같다.

- [ ] **Step 1: 실패하는 시험 작성** (fake-indexeddb, 가짜 `GeneratorClient`와 `gpuWith`)

```ts
it("WebGPU가 없으면 unavailable로 저장하고 엔진을 건드리지 않는다", async () => {
  const { result } = renderHook(() => useGenerator(client, undefined));
  await waitFor(() => expect(result.current.capability?.status).toBe("unavailable"));
  expect(result.current.autoReplace).toBe(false); expect(result.current.offerPending).toBe(false);
  expect(client.load).not.toHaveBeenCalled();
  expect((await loadGeneratorSettings()).capability).toMatchObject({ status: "unavailable", reason: "no-webgpu" });
});
it("내려받지 않았으면 제안하고, 나중에를 누르면 다시 제안하지 않는다", async () => { /* isCached false → offerPending true → dismissOffer → false, offered 저장 */ });
it("내려받기는 load 뒤에 속도를 재서 저장한다", async () => {
  /* download() → client.load 호출 → 가짜 상태를 ready로 → measureSpeed 5 → capability { status: "ready", decodeTokensPerSec: 5 } */
});
it("느리면 기본값이 꺼짐이고, 켜면 켜진다", async () => { /* measureSpeed 2 → slow, autoReplace false → setAutoReplace(true) → true, 저장값 true */ });
it("내려받은 PC에서 자동 교체가 켜져 있으면 열자마자 엔진을 불러온다", async () => {
  /* 저장값 autoReplace true, isCached true, 저장된 속도 6 → client.load 호출 */
});
it("속도를 모르는 채로 내려받혀 있으면 엔진을 불러온 뒤에 속도를 잰다", async () => { /* ... */ });
it("엔진을 불러오다 실패하면 capability에 load-failed를 남기고 autoReplace는 false", async () => { /* ... */ });
```

- [ ] **Step 2:** 실패 확인
- [ ] **Step 3: 구현.** 마운트할 때 저장값을 읽고 `probeGpu(gpu, client.modelId)`와 `client.isCached()`로 `decideStatus`를 계산하여 저장한다(저장된 `decodeTokensPerSec`는 같은 `modelId`일 때만 쓴다). 상태가 `ready`·`slow`이고 `autoReplace`가 true면 `client.load()`를 부른다. 엔진이 `ready`가 되었는데 속도를 모르면 `measureSpeed()`를 한 번 부르고 결과로 상태를 다시 계산해 저장한다. 엔진이 `failed`가 되면 `capability.reason = "load-failed"`로 저장하고 `autoReplace`를 false로 본다. `recheck`는 같은 계산을 다시 한다. 화면에서 쓰는 상태는 `useSyncExternalStore`로 `client`를 구독한다(1부의 `useEmbedderState`와 같은 방식).
- [ ] **Step 4:** `npm test && npx tsc --noEmit` → PASS
- [ ] **Step 5: Commit** `feat(ui): 선생님 화면의 PC 사양 상태와 자동 교체 설정 보관`

---

### Task 8: 설정 화면의 카드와 처음 내려받기 제안

**Files:**
- Create: `src/ui/teacher/GeneratorCard.tsx`, `GeneratorCard.module.css`, `GeneratorOffer.tsx`, `GeneratorOffer.module.css`, `src/ui/teacher/generator.test.tsx`
- Modify: `src/ui/teacher/SettingsScreen.tsx`, `src/App.tsx`, `src/main.tsx`, `src/ui/teacher/shell.test.tsx`(가짜 생성기 전달)

**Interfaces:**
- Consumes: `GeneratorView`(Task 7), `GENERATOR.downloadMB`, `createGeneratorClient`(Task 6).
- Produces: `App({ embedder, generator }: { embedder: EmbedderClient; generator?: GeneratorClient })`. `generator`를 생략하면 `null`로 보므로, 2부의 관리자 화면 시험(`grep -rln "<App" src`)은 고치지 않아도 된다. `TeacherApp`은 맨 위에서 `useGenerator(generator ?? null)`을 부르고(React 훅은 조건 없이 불러야 한다), 그 `GeneratorView`를 `WriteScreen`(prop 이름 `generator`)과 `SettingsScreen`(prop 이름 `generator`)에 넘긴다. `main.tsx`는 `createGeneratorClient(GENERATOR.modelId)`를 한 번 만든다. 화면 시험의 가짜 `GeneratorClient`는 `isCached`가 false를, `getState`가 idle을 돌려주고 나머지는 `vi.fn()`이다.

화면 문구(N은 `GENERATOR.downloadMB[모델 id]`를 천 단위 쉼표로 적은 값, n은 `Math.round(progress * 100)`):

| 상태 | `GeneratorCard`(제목 "초안 자동 교체")의 내용 |
|---|---|
| `capability === null` | "PC 사양을 확인하는 중입니다" |
| `unavailable` | "이 PC에서는 자동 교체를 사용할 수 없습니다. 치환 초안과 senGPT용 프롬프트는 그대로 사용할 수 있습니다." [사양 다시 검사] |
| `not-downloaded`, 엔진 idle | "초안 보조 모델(약 NMB)을 내려받으면, 초안을 만든 뒤에 과거 주제가 남은 표현을 이 PC에서 자동으로 바꿉니다." [모델 내려받기] |
| 엔진 loading | "초안 보조 모델 내려받는 중 n%" |
| 엔진 failed | "초안 보조 모델을 불러오지 못했습니다" [다시 시도] |
| `ready`·`slow` | "초안 보조 모델 준비됨", 확인란 "초안을 만든 뒤 자동 교체 실행" |
| `slow`에 덧붙임 | "이 PC에서는 자동 교체가 느릴 수 있어 기본으로 꺼 두었습니다." |

`GeneratorOffer`(작성 화면의 맨 위, `offerPending`일 때만): 제목 "이 PC에서 초안 보조 모델을 사용할 수 있습니다", 본문 "모델(약 NMB)을 내려받으면 초안을 만든 뒤에 과거 주제가 남은 표현을 자동으로 바꿉니다. 내려받기는 처음 한 번만 필요하며, 설정 화면에서 나중에 내려받을 수도 있습니다.", 버튼 [내려받기](`download()`와 `dismissOffer()`)와 [나중에](`dismissOffer()`).

- [ ] **Step 1: 실패하는 시험 작성.** 위 표의 각 줄을 가짜 `GeneratorView`로 그려 문구와 버튼을 확인하는 시험, 확인란을 누르면 `setAutoReplace(false)`가 불리는 시험, `GeneratorOffer`의 두 버튼 시험, 그리고 `shell.test.tsx`에 "WebGPU가 없는 PC(`navigator.gpu` 없음)에서 작성 화면에 `초안 보조 모델`이라는 글자가 없다"는 시험을 더한다.
- [ ] **Step 2:** 실패 확인. **Step 3:** 구현. 카드는 1부의 `Card`, `Button`과 `SettingsScreen.module.css`의 글자 스타일을 그대로 쓰며, `SettingsScreen`의 "의미 검색 모델" 카드 바로 아래에 둔다. **Step 4:** `npm test && npx tsc --noEmit` → PASS
- [ ] **Step 5: Commit** `feat(ui): 설정 화면의 초안 자동 교체 카드와 처음 내려받기 제안`

---

### Task 9: 작성 화면의 자동 교체

**Files:**
- Modify: `src/ui/teacher/useWriteSession.ts`, `src/ui/teacher/WriteScreen.tsx`, `src/ui/teacher/DraftCard.tsx`, `src/ui/teacher/DraftCard.module.css`, `src/ui/teacher/writeDraft.test.tsx`
- Create: `src/ui/teacher/writeAuto.test.tsx`

**Interfaces:**
- Consumes: `GeneratorView`(Task 7), `buildEditMessages`(Task 4), `parseEdits`, `applyEdits`, `revertEdit`, `liveEdits`, `autoReplaceTopic`, `AppliedEdit`(Task 3), `review`의 `autoEdits` 인자(Task 4).
- Produces:

```ts
// useWriteSession(data, embedder, now?, generator?: GeneratorView | null)
export type AutoStatus = "off" | "waiting-engine" | "running" | "done" | "none" | "stopped";
export interface WriteSession { /* 기존 필드 */
  auto: { status: AutoStatus; applied: AppliedEdit[] }; // applied는 liveEdits로 거른 목록
  stopAuto(): void; revertAuto(id: number): void;
}
```

`DraftCard`의 표시: 상태 표지는 `auto.status === "done"`이고 `applied`가 1건 이상이면 "이 PC에서 자동 생성", 그 밖에는 "치환 초안"이다. 상태별 한 줄(`role="status"`): `waiting-engine` "초안 보조 모델을 준비하는 중입니다", `running` "과거 주제가 남은 표현을 찾는 중입니다" + [중지], `none` "자동으로 바꿀 표현을 찾지 못했습니다", `stopped` "자동 교체를 중지했습니다". `done`이면 초안 아래에 "자동으로 바꾼 표현" 목록을 두고 항목마다 `${find} → ${replace}`와 [되돌리기]를 둔다.

- [ ] **Step 1: 실패하는 시험 작성** (`writeAuto.test.tsx`, 1부의 가상 데이터 d-0001과 가짜 `GeneratorView`: `autoReplace: true`, `engine.status: "ready"`, `client.proposeEdits`는 시험마다 정함)

```ts
it("주제를 바꿔 초안을 만들면 교체를 적용하고 표지를 바꾼다", async () => {
  propose.mockResolvedValue('{"edits":[{"find":"AI 융합교실","replace":"컴퓨터실"}]}');
  /* 검색 → d-0001 선택 → 주제 입력란에 "코딩 캠프" → 초안 만들기 */
  expect(await screen.findByText("이 PC에서 자동 생성")).toBeInTheDocument();
  expect(screen.getAllByTestId("highlight-auto").map((e) => e.textContent)).toEqual(["컴퓨터실"]);
  expect(propose.mock.calls[0][0].user).toContain("과거 주제: AI 해커톤\n새 주제: 코딩 캠프");
});
it("주제를 확정하지 않았으면 실행하지 않는다", () => { /* 초안 만들기만 → propose 호출 0, "치환 초안" */ });
it("모든 교체가 버려지면 안내하고 치환 초안을 유지한다", async () => {
  propose.mockResolvedValue('{"edits":[{"find":"1. 관련","replace":"2. 관련"}]}');
  expect(await screen.findByText("자동으로 바꿀 표현을 찾지 못했습니다")).toBeInTheDocument();
  expect(screen.getByText("치환 초안")).toBeInTheDocument();
});
it("시간 초과나 JSON이 아닌 응답도 같은 안내", async () => { /* reject Error("timeout"), resolve "모르겠습니다" */ });
it("중지를 누르면 interrupt하고, 늦게 온 결과를 적용하지 않는다", async () => {
  /* propose를 수동으로 resolve하는 deferred → 중지 클릭 → client.interrupt 호출, "자동 교체를 중지했습니다" → deferred.resolve(교체 1건) → highlight-auto 없음 */
});
it("결과가 오기 전에 초안을 다시 만들거나 다른 기안을 고르면 늦은 결과를 버린다", async () => { /* Review Focus 1 */ });
it("결과가 오기 전에 초안을 고쳤으면 고친 초안으로 검증한다", async () => {
  /* deferred → "AI 융합교실"이 든 문단을 편집해 지움 → resolve → "자동으로 바꿀 표현을 찾지 못했습니다" */
});
it("되돌리기는 그 교체만 되돌리고 목록에서 뺀다", async () => { /* 교체 2건 → 첫 번째 되돌리기 → 원래 글자, 목록 1건 */ });
it("엔진이 준비되지 않았으면 기다리지 않고 안내만 한다", () => { /* engine.status "loading" → "초안 보조 모델을 준비하는 중입니다", propose 0 */ });
it("사용 기록의 draft 사건에 적용과 버려진 건수만 남긴다", async () => {
  /* 교체 2건 중 1건 버려짐 → exportUsage()의 마지막 draft 사건 { autoApplied: 1, autoDiscarded: 1 }, JSON.stringify에 "컴퓨터실"이 없음 */
});
it("generator가 없거나 autoReplace가 false면 1부와 같다", () => { /* propose 0, 상태 줄 없음 */ });
```

`autoDiscarded`는 `applyEdits`의 `discarded` 건수와 `parseEdits`의 `invalid`를 더한 값이고, JSON이 아니면 0이다.

- [ ] **Step 2:** 실패 확인
- [ ] **Step 3: 구현.** `makeDraft`에서 치환 초안을 `setBuilt`한 뒤 `autoReplaceTopic`이 주제를 돌려주고 `generator?.autoReplace`가 true면, 엔진이 `ready`일 때 실행 번호(`latestAuto` ref)를 올리고 `proposeEdits(buildEditMessages(...))`를 부른다. 결과가 오면 실행 번호가 같을 때만, 그 순간의 `built.draft`에 `parseEdits`와 `applyEdits(draft, edits, result.accepted)`를 적용한다. `choose`, `makeDraft`, `stopAuto`는 실행 번호를 올려 늦은 결과를 버린다(`stopAuto`는 `client.interrupt()`도 부른다). `findings`는 `review(..., liveEdits(draft, applied))`로 계산하고, `auto.applied`도 `liveEdits`로 거른다. `draft` 사건은 자동 교체를 실행하지 않으면 지금처럼 바로, 실행하면 끝난 뒤(또는 실행 번호가 바뀐 순간 0/0으로) 기록한다.
- [ ] **Step 4:** `npm test && npx tsc --noEmit` → PASS
- [ ] **Step 5: Commit** `feat(ui): 초안을 만든 뒤 브라우저 모델의 자동 교체와 중지, 건별 되돌리기`

---

### Task 10: 측정 사례와 지표

**Files:**
- Create: `fixtures/eval/cases.json`, `fixtures/eval/cases.test.ts`, `src/core/evalMetrics.ts`, `src/core/evalMetrics.test.ts`

**Interfaces:**
- Consumes: `substitute`, `initialValues`(substitute.ts), `AppliedEdit`(Task 3), `GENERATOR.timeLimitMs`.
- Produces:

```ts
export interface EvalCase { id: string; docId: string; request: string; newSubject: string; values?: Record<string, string>; oldTerms: string[] }
export const EVAL_SCHOOL_YEAR = 2026;
export const EVAL_MIN_CASES = 20;
/** 주제는 newSubject로 확정하고, 그 밖의 입력란은 case.values(없으면 빈 값)로 치환 초안을 만든다. */
export function caseDraft(doc: GianDocument, c: EvalCase): SubstituteResult;
export function countTerms(draft: Draft, terms: string[]): number;
export interface EvalRow { caseId: string; modelId: string; leftoverBefore: number; leftoverAfter: number; applied: AppliedEdit[]; discarded: number; wrongIds: number[]; ms: number; error?: "timeout" | "not-json" | "failed" }
export interface Verdict { cases: number; wrong: number; leftoverBefore: number; leftoverAfter: number; slowCases: number;
  checks: { enoughCases: boolean; noWrong: boolean; fewerLeftovers: boolean; withinTime: boolean }; pass: boolean }
export function judge(rows: EvalRow[], limits?: { minCases: number; timeLimitMs: number }): Verdict;
```

- [ ] **Step 1: 사례 작성.** `fixtures/eval/cases.json`에 사례를 20건 이상 둔다. 모든 사례는 본문이 있고 `subject` 항목이 있는 가상 기안을 가리키며, `newSubject`는 그 기안의 주제와 다르다. 세 유형(운영 계획, 강사 수당 지급 품의, 결과 보고)이 모두 들어가야 한다. `oldTerms`에는 치환 초안을 직접 읽고 과거 주제에만 맞는 표현(예: d-0001을 `코딩 캠프`로 바꿀 때의 `AI 융합교실`)을 적으며, `oldTerms`가 1개 이상인 사례가 10건 이상이어야 한다. 가상 기안에서 그런 표현을 10건 찾지 못하면, 찾은 건수를 보고하고 사용자에게 가상 기안에 주제 고유 표현을 더할지 묻는다(더하면 `npm run fixture:build`와 `npm run eval:search`를 다시 실행하고 README의 검색 수치를 갱신해야 한다).
- [ ] **Step 2: 실패하는 시험 작성**

```ts
// fixtures/eval/cases.test.ts — fixtures/dist/gian-sample-2026-11.json을 읽는다
it("사례는 20건 이상이고 세 유형을 모두 다룬다", () => { /* EVAL_MIN_CASES, typeId 집합 크기 3, id 중복 없음 */ });
it.each(cases)("$id: 본문과 주제가 있고, oldTerms가 치환 초안에 실제로 있다", (c) => {
  const doc = data.documents.find((d) => d.id === c.docId)!;
  expect(doc.body).not.toBeNull();
  expect(doc.fields.find((f) => f.kind === "subject")!.original).not.toBe(c.newSubject);
  const { draft } = caseDraft(doc, c);
  for (const t of c.oldTerms) expect(countTerms(draft, [t])).toBeGreaterThan(0);
});
it("oldTerms가 있는 사례가 10건 이상", () => { /* ... */ });
// src/core/evalMetrics.test.ts
it("countTerms는 글자 단위마다 겹치지 않게 센다", () => { /* 제목 1 + 문단 2 + 칸 1 = 4 */ });
it("caseDraft는 주제를 확정하고 학년도를 2026으로 둔다", () => { /* result.subjectChanged true, 제목에 2026학년도 */ });
it("통과 판정", () => {
  const row = (o: Partial<EvalRow>): EvalRow => ({ caseId: "c", modelId: "m", leftoverBefore: 2, leftoverAfter: 1, applied: [], discarded: 0, wrongIds: [], ms: 1000, ...o });
  const twenty = Array.from({ length: 20 }, () => row({}));
  expect(judge(twenty).pass).toBe(true);
  expect(judge(twenty.slice(1)).checks.enoughCases).toBe(false);
  expect(judge([...twenty.slice(1), row({ wrongIds: [1] })]).checks.noWrong).toBe(false);
  expect(judge(twenty.map((r) => ({ ...r, leftoverAfter: 2 }))).checks.fewerLeftovers).toBe(false);
  expect(judge([...twenty.slice(1), row({ ms: 30_001 })])).toMatchObject({ slowCases: 1, checks: { withinTime: false } });
  expect(judge([...twenty.slice(1), row({ error: "timeout", ms: 30_000 })]).checks.withinTime).toBe(false);
});
```

`error: "timeout"`인 행은 시간 상한을 넘은 사례로 센다.

- [ ] **Step 3:** 실패 확인. **Step 4:** 구현. **Step 5:** `npm test` → PASS
- [ ] **Step 6: Commit** `test(fixture): 자동 교체 품질 측정 사례와 통과 판정 지표 추가`

---

### Task 11: 품질 측정 화면 `#/eval`

**Files:**
- Create: `src/ui/eval/EvalApp.tsx`, `EvalApp.module.css`, `EvalTable.tsx`, `EvalTable.module.css`, `useEvalRun.ts`, `src/ui/eval/eval.test.tsx`
- Modify: `src/ui/useHashRoute.ts`, `src/ui/useHashRoute.test.ts`, `src/App.tsx`

**Interfaces:**
- Consumes: `parseDataFile`(dataFile.ts), `probeGpu`(Task 5), `createGeneratorClient`(Task 6), `buildEditMessages`(Task 4), `parseEdits`, `applyEdits`(Task 3), `caseDraft`, `countTerms`, `judge`, `EvalCase`, `EvalRow`(Task 10), `FilePickButton`, `DATA_FILE_ACCEPT`, `Card`, `Button`, `Download`·`downloadText`(src/ui/admin/download.ts).
- Produces: `Route`에 `{ screen: "eval" }`(`#/eval`). `App`은 이 경로에서 `React.lazy(() => import("./ui/eval/EvalApp"))`를 `Suspense`로 그린다. `EvalApp({ makeClient = createGeneratorClient, gpu = navigator.gpu, now = () => performance.now(), download = downloadText })`.

화면 구성(위에서 아래로, 제목 "자동 교체 품질 측정"):
1. 카드 "데이터 파일": [데이터 파일 선택]. 고른 파일은 메모리에만 둔다. 사례의 `docId`가 파일에 없으면 "이 데이터 파일에 없는 사례 N건은 건너뜁니다"를 표시한다.
2. 카드 "PC 사양": 후보마다 `probeGpu` 결과("사용 가능 · 어댑터 설명" 또는 실패 이유 `no-webgpu` "WebGPU 없음", `no-adapter` "어댑터 없음", `no-shader-f16` "shader-f16 없음", `small-limits` "버퍼 한도 부족").
3. 카드 "측정": 후보 선택(사양을 통과한 후보만 고를 수 있음), [측정 시작], 측정 중에는 [중지]와 "모델 불러오는 중 n%" 또는 "사례 k/N 측정 중". 측정은 사례마다 `caseDraft` → `buildEditMessages` → `proposeEdits` → `parseEdits` → `applyEdits(draft, edits, result.accepted)` → 지표 계산의 차례로 하나씩 한다. 다른 후보로 바꾸면 앞 클라이언트를 `unload()`한다.
4. `EvalTable`: 열은 "사례", "요청", "과거 주제 표현(치환 → 자동)", "적용", "버려짐", "잘못 바뀐 표현", "시간(초)". "잘못 바뀐 표현" 칸에는 적용된 교체마다 `${find} → ${replace}`와 확인란 "잘못 바뀜"을 두며, 확인란을 바꾸면 그 행의 `wrongIds`가 바뀌고 판정이 다시 계산된다. 오류가 있는 행은 "시간 초과", "JSON이 아님", "실행 실패"를 표시한다.
5. 판정 줄: "사례 N건(20건 이상) · 잘못 바뀐 표현 N건(0건) · 과거 주제 표현 A → B(줄어야 함) · 30초 초과 N건(0건)"과 "통과" 또는 "미통과". 아래에 "모델별 결과" 표(이번 화면에서 측정한 모델마다 판정 한 줄)를 둔다.
6. [결과 내려받기]: `{ measuredAt, modelId, adapter, rows, verdict }`를 `gian-eval-${modelId}-${YYYY-MM-DD}.json`으로 내려받는다.

- [ ] **Step 1: 실패하는 시험 작성** (가짜 `makeClient`가 사례마다 정해진 응답을 돌려주고, `gpuWith(["shader-f16"], big)`)

```ts
it("#/eval 경로", () => expect(parseRoute("#/eval")).toEqual({ screen: "eval" }));
it("가상 데이터 파일로 모든 사례를 측정하고 판정을 보여 준다", async () => {
  /* 데이터 파일 선택 → 첫 후보 선택 → 측정 시작 → 표의 행 수 === cases.length → "통과" 또는 "미통과" 글자가 있음 */
});
it("잘못 바뀜을 표시하면 미통과로 바뀐다", async () => { /* 모든 사례가 통과하도록 만든 가짜 응답 → "통과" → 확인란 하나 → "미통과" */ });
it("사양을 통과하지 못한 후보는 고를 수 없다", () => { /* gpu undefined → 모든 후보 비활성, "WebGPU 없음" */ });
it("중지하면 interrupt하고 남은 사례를 건너뛴다", async () => { /* ... */ });
it("결과 내려받기의 파일 이름과 내용", async () => { /* download 가짜 → 이름 형식, rows 길이 */ });
```

- [ ] **Step 2:** 실패 확인. **Step 3:** 구현. **Step 4:** `npm test && npx tsc --noEmit && npm run build` → PASS. `grep -l "자동 교체 품질 측정" dist/assets/*.js`가 첫 묶음(`index-*.js`)이 아니어야 한다.
- [ ] **Step 5: Commit** `feat(ui): 후보 모델의 자동 교체 품질을 표로 비교하는 측정 화면`

---

### Task 12: 실제 브라우저 확인, 측정, 문서

**Files:**
- Create: `docs/browser-model-comparison.md`
- Modify: `README.md`, (사용자가 결정하면) `src/config.ts`

**Interfaces:**
- Consumes: 앞 Task의 모든 화면과 `fixtures/dist/gian-sample-2026-11.json`.

- [ ] **Step 1: 실제 브라우저 확인.** `npm run build` 뒤에 `.claude/launch.json`의 `gian-preview`로 미리보기를 연다. ① `#/`에 가상 데이터 파일을 불러온 뒤 내려받기 제안이 나타나는지(WebGPU가 있는 경우) 또는 나타나지 않는지(없는 경우) 확인한다. ② 설정 화면에서 [모델 내려받기]를 눌러 진행률, "초안 보조 모델 준비됨", 측정된 속도에 따른 상태를 확인한다. ③ `AI 해커톤 운영 계획`으로 검색하여 d-0001을 고르고 주제를 `코딩 캠프`로 바꿔 초안을 만든 뒤, 상태 줄, 파란 강조, [되돌리기], [중지]를 확인한다. ④ 콘솔에 CSP 위반과 오류가 없고, 네트워크 요청이 같은 출처, `huggingface.co`(와 그 하위 도메인, `*.hf.co`), `raw.githubusercontent.com`뿐이며, 요청 주소와 본문에 요청 문장과 초안의 글자가 없는지 확인한다. ⑤ 개발자 도구에서 `navigator.gpu`를 없앤 창(예: `--disable-features=WebGPU`로 연 Chrome)이나 WebGPU가 없는 환경에서 `#/`가 1부와 같이 동작하고 작성 화면에 자동 교체 안내가 없는지 확인한다. 미리보기 브라우저가 WebGPU를 지원하지 않으면 그 사실을 보고하고, 사용자의 Chrome에서 ②·③을 확인해 달라고 요청한다.
- [ ] **Step 2: 후보 측정.** `#/eval`에서 세 후보를 차례로 측정한다(내려받기 합계는 Task 2의 `downloadMB` 합계이므로, 시작하기 전에 사용자에게 용량을 알리고 동의를 받는다). 적용된 교체를 하나씩 읽고 잘못 바뀐 것에 표시한 뒤 결과 파일을 내려받는다.
- [ ] **Step 3: 측정 결과 문서.** `docs/browser-model-comparison.md`를 `docs/embedding-model-comparison.md`와 같은 구성(측정일, 측정 환경, 한 줄 결론, 용어, 측정 방법, 결과 표, 사례별 관찰, 한계)으로 쓴다. 측정 방법 절에는 사례 하나가 측정되는 차례를 코드의 함수 이름과 같은 이름으로 그린 Mermaid 도식을 넣는다. 측정 환경에는 이 Mac의 GPU와 브라우저를 적고, 교무실 PC에서는 아직 측정하지 않았다면 그 사실과 배포 뒤에 같은 화면으로 다시 측정해야 한다는 점을 적는다. 결론은 측정 결과만 요약하고, 채택과 기본값은 사용자의 결정으로 남긴다.
- [ ] **Step 4: README 갱신.** "현재 구현된 범위"의 마지막 문장("브라우저 안에서의 자동 생성은 아직 만들지 않았습니다")을 3부의 내용으로 바꾸고, `## 초안 자동 교체` 절에 위 "전체 흐름" 도식을 코드의 상태 이름과 문구에 맞춘 Mermaid 도식, 사용 조건(WebGPU, `shader-f16`, 내려받기 용량), 네트워크 허용 대상, `#/eval`의 사용법(가상 데이터 파일을 고르고 후보를 고른 뒤 잘못 바뀐 교체에 표시)과 `docs/browser-model-comparison.md`로 가는 연결을 적는다. "폴더 구성"과 "알려진 한계"에 3부의 파일과 한계(교무실 PC에서 미측정, 속도 기준값은 시범 운영에서 보정)를 더한다.
- [ ] **Step 5: 도식 확인.** README와 새 문서의 모든 Mermaid 도식을 실제로 그려서 오류가 없는지 확인한다(예: 미리보기 브라우저에서 Mermaid로 그리는 임시 HTML을 scratchpad에 만들어 연다). Task 1을 건너뛰었다면 여기서 사용자에게 교무실 PC의 WebGPU 확인 결과를 다시 묻는다.
- [ ] **Step 6: Commit** `docs: 초안 보조 모델 후보의 측정 결과와 README의 자동 교체 설명 추가`
- [ ] **Step 7: 결정 요청.** 측정 표를 근거로 `GENERATOR.modelId`와 `GENERATOR.defaultOn`을 어떻게 둘지 사용자에게 묻는다. 사용자가 정하면 그 값만 바꾸고 `npm test`를 통과시킨 뒤 `chore(config): 측정 결과에 따라 초안 보조 모델과 자동 교체 기본값 확정`으로 커밋한다. 사용자가 교무실 PC에서 측정한 뒤에 정하겠다고 하면 값을 바꾸지 않는다.
