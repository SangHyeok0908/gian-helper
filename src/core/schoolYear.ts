// 학년도는 3월 1일에 시작한다. 1~2월은 전년도이다(지역 시간 기준).
export function schoolYearOf(date: Date): number {
  return date.getMonth() < 2 ? date.getFullYear() - 1 : date.getFullYear();
}
