const JOSA = /^(으로|로|을|를|은|는|이|가|와|과)(?=$|[\s.,)])/;
const HANGUL_FIRST = 0xac00;
const HANGUL_LAST = 0xd7a3;
const RIEUL_FINAL = 8;

// following 앞머리에 있는 조사(없으면 "")
export function leadingJosa(following: string): string {
  return JOSA.exec(following)?.[1] ?? "";
}

// replacement의 마지막 글자에 맞게 following 앞머리의 조사를 고쳐 following 전체를 반환한다.
export function fixJosa(replacement: string, following: string): string {
  const m = JOSA.exec(following);
  if (!m) return following;
  const code = replacement.charCodeAt(replacement.length - 1);
  if (!(code >= HANGUL_FIRST && code <= HANGUL_LAST)) return following;
  const final = (code - HANGUL_FIRST) % 28;
  const has = final !== 0;
  const fixed = {
    을: has ? "을" : "를",
    를: has ? "을" : "를",
    은: has ? "은" : "는",
    는: has ? "은" : "는",
    이: has ? "이" : "가",
    가: has ? "이" : "가",
    와: has ? "과" : "와",
    과: has ? "과" : "와",
    으로: !has || final === RIEUL_FINAL ? "로" : "으로",
    로: !has || final === RIEUL_FINAL ? "로" : "으로",
  }[m[1] as "을"];
  return fixed + following.slice(m[1].length);
}
