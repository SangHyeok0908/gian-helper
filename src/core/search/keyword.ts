export function normalize(text: string): string {
  return text
    .normalize("NFC")
    .toLowerCase()
    .replace(/[\s\p{P}]/gu, "");
}

function bigrams(s: string): Set<string> {
  const out = new Set<string>();
  for (let i = 0; i + 1 < s.length; i++) out.add(s.slice(i, i + 2));
  return out;
}

export function keywordScore(query: string, docText: string): number {
  const q = normalize(query);
  if (q.length === 0) return 0;
  const d = normalize(docText);
  if (q.length === 1) return d.includes(q) ? 1 : 0;
  const qs = bigrams(q);
  const ds = bigrams(d);
  let hit = 0;
  for (const g of qs) if (ds.has(g)) hit++;
  return hit / qs.size;
}
