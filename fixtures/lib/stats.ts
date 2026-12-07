const Z = 1.96; // 95% 구간

/** 95% 윌슨 구간. 요청이 없으면 null. */
export function wilson(hits: number, n: number): { low: number; high: number } | null {
  if (n === 0) return null;
  const p = hits / n;
  const z2 = Z * Z;
  const denom = 1 + z2 / n;
  const center = (p + z2 / (2 * n)) / denom;
  const half = (Z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / denom;
  return { low: Math.max(0, center - half), high: Math.min(1, center + half) };
}

/** 한쪽만 적중한 건수 두 개로 구한 맥니마 정확 검정의 양측 p값. */
export function mcnemarExact(onlyA: number, onlyB: number): number {
  const n = onlyA + onlyB;
  if (n === 0) return 1;
  const k = Math.min(onlyA, onlyB);
  let term = Math.pow(0.5, n); // C(n, 0) × 0.5^n
  let tail = 0;
  for (let i = 0; i <= k; i++) {
    tail += term;
    term = (term * (n - i)) / (i + 1);
  }
  return Math.min(1, 2 * tail);
}

export function rate(hits: number, n: number): string {
  return n === 0 ? "0/0 (-)" : `${hits}/${n} (${((hits / n) * 100).toFixed(1)}%)`;
}
