import type { AuthoredBlock, AuthoredDoc } from "../lib/markup";
import { hackathon } from "./reference";
import { calc, dateText, docId, f, LETTERS, shiftedIso, SUBJECT_FIELD, total, won, YEAR_FIELD, itemAmount, type EventSpec } from "./types";

const FUND = "학교회계 일반운영비";

export const events: Record<string, EventSpec> = {
  hack25: {
    key: "hack25", subject: "AI 해커톤", year: 2025, dept: "창의융합부", date: [2025, 9, 12], time: "13:00~17:00",
    audience: "1~2학년 희망 학생 40명", place: "AI 융합교실", purpose: "인공지능 활용 문제 해결 경험 제공",
    program: "팀별 아이디어 구상, 시제품 제작, 발표 및 시상",
    items: [{ label: "간식비", unit: 5000, qty: 40, unitLabel: "명" }, { label: "운영비", unit: 1000000, qty: 1, unitLabel: "식" }],
    instructor: { affil: "지역 소프트웨어 교육기관", hours: 4, rate: 80000, trip: 20000 },
    feeTitle: "외부 강사 수당 지급 품의", fund: FUND, actual: "38명",
    achievement: "참가 학생 38명이 9개 팀으로 시제품을 제작하였으며, 우수 팀 3개 팀을 시상함.",
    improvement: "제작 시간이 부족하다는 의견이 많아 다음 행사에서는 운영 시간을 1시간 늘릴 필요가 있음.", ratio: 0.97,
  },
  code24: {
    key: "code24", subject: "코딩 캠프", year: 2024, dept: "창의융합부", date: [2024, 7, 23], time: "09:00~16:00",
    audience: "1~2학년 희망 학생 30명", place: "컴퓨터실 1·2", purpose: "프로그래밍 기초 역량과 논리적 사고력 신장",
    program: "파이썬 기초 실습, 미니 프로젝트 제작, 결과물 공유",
    items: [{ label: "교재 및 자료", unit: 8000, qty: 30, unitLabel: "권" }, { label: "점심 및 간식비", unit: 7000, qty: 30, unitLabel: "명" }, { label: "수료증 제작", unit: 1000, qty: 30, unitLabel: "장" }],
    schedule: [["09:00~10:00", "개회 및 프로그래밍 기초 이해"], ["10:00~12:00", "파이썬 기초 실습"], ["13:00~15:30", "미니 프로젝트 제작"], ["15:30~16:00", "결과 공유 및 수료"]],
    instructor: { affil: "지역 소프트웨어 교육기관", hours: 6, rate: 80000, trip: 30000 },
    feeTitle: "외부 강사 수당 지급 품의", fund: FUND, actual: "28명",
    achievement: "수강 학생 28명 전원이 미니 프로젝트를 완성하였고, 만족도 조사에서 90% 이상이 만족하였다고 응답함.",
    improvement: "실습 속도 차이가 커서 수준별 보조 강사 배치가 필요함.", ratio: 0.95,
  },
  code25: {
    key: "code25", subject: "코딩 캠프", year: 2025, dept: "창의융합부", date: [2025, 7, 22], time: "09:00~16:00",
    audience: "1~2학년 희망 학생 36명", place: "컴퓨터실 1·2", purpose: "프로그래밍 기초 역량과 문제 해결력 신장",
    program: "블록 코딩과 파이썬 실습, 모둠별 앱 기획, 발표회",
    items: [{ label: "교재 및 자료", unit: 8000, qty: 36, unitLabel: "권" }, { label: "점심 및 간식비", unit: 7000, qty: 36, unitLabel: "명" }, { label: "수료증 제작", unit: 1000, qty: 36, unitLabel: "장" }],
    schedule: [["09:00~09:30", "개회 및 오리엔테이션"], ["09:30~12:00", "블록 코딩과 파이썬 실습"], ["13:00~15:00", "모둠별 앱 기획 및 제작"], ["15:00~16:00", "발표회 및 수료"]],
    instructor: { affil: "지역 소프트웨어 교육기관", hours: 6, rate: 90000, trip: 30000 },
    feeTitle: "강사료 지급 품의", fund: FUND, actual: "35명",
    achievement: "수강 학생 35명이 모둠별로 앱 기획안을 발표하였으며, 지난해보다 실습 시간을 늘려 만족도가 높아짐.",
    improvement: "참가 신청이 정원을 넘어 다음 연도에는 반을 나누어 운영하는 방안을 검토할 필요가 있음.", ratio: 0.96,
  },
  career24: {
    key: "career24", subject: "진로 특강", year: 2024, dept: "진로진학부", date: [2024, 5, 17], time: "13:30~15:20",
    audience: "1학년 전체 학생 180명", place: "대강당", purpose: "다양한 직업 세계 이해와 진로 설계 능력 신장",
    program: "분야별 전문가 강연과 질의응답",
    items: [{ label: "강사 수당", unit: 100000, qty: 2, unitLabel: "시간" }, { label: "강사 교통비", unit: 30000, qty: 1, unitLabel: "회" }, { label: "다과비", unit: 3000, qty: 10, unitLabel: "인분" }],
    instructor: { affil: "지역 진로체험지원센터", hours: 2, rate: 100000, trip: 30000 },
    feeTitle: "외부 강사 수당 지급 품의", fund: FUND, actual: "176명",
    achievement: "1학년 학생 176명이 참석하였고, 강연 후 진로 상담을 신청한 학생이 24명 있었음.",
    improvement: "강연 분야를 학생 희망 계열에 맞추어 사전 조사 후 선정할 필요가 있음.", ratio: 1,
  },
  career25: {
    key: "career25", subject: "진로 특강", year: 2025, dept: "진로진학부", date: [2025, 5, 16], time: "13:30~15:20",
    audience: "1~2학년 전체 학생 330명", place: "대강당", purpose: "계열별 진로 탐색과 학업 설계 지원",
    program: "인공지능, 보건, 교육 분야 전문가 강연 및 질의응답",
    items: [{ label: "강사 수당", unit: 100000, qty: 4, unitLabel: "시간" }, { label: "강사 교통비", unit: 30000, qty: 2, unitLabel: "명" }, { label: "다과비", unit: 3000, qty: 15, unitLabel: "인분" }],
    instructor: { affil: "지역 진로체험지원센터", hours: 4, rate: 100000, trip: 60000 },
    feeTitle: "진로 특강 강사 수당 지급 품의", fund: FUND, actual: "321명",
    achievement: "학생 321명이 참여하였고, 사전 희망 조사를 반영하여 3개 분야 강연을 운영함.",
    improvement: "2개 학년이 함께 참석하여 좌석이 부족하였으므로 학년별 시간 분리를 검토함.", ratio: 0.98,
  },
  read24: {
    key: "read24", subject: "독서 토론 한마당", year: 2024, dept: "교과연구부", date: [2024, 10, 11], time: "13:00~16:00",
    audience: "학급 대표 팀 24명", place: "도서관", purpose: "독서 습관 형성과 비판적 사고력, 의사소통 능력 신장",
    program: "선정 도서 찬반 토론, 심사 및 시상",
    items: [{ label: "도서 구입비", unit: 12000, qty: 24, unitLabel: "권" }, { label: "시상품", unit: 10000, qty: 8, unitLabel: "개" }],
    instructor: { affil: "지역 독서교육협회", hours: 3, rate: 70000, trip: 0 },
    feeTitle: "토론 지도 강사 수당 지급 품의", fund: FUND, actual: "24명",
    achievement: "학급 대표 8개 팀이 참가하여 찬반 토론을 진행하였음.",
    improvement: "토론 주제 도서를 한 달 전에 안내하여 준비 기간을 늘릴 필요가 있음.", ratio: 0.9,
  },
  read25: {
    key: "read25", subject: "독서 토론 한마당", year: 2025, dept: "교과연구부", date: [2025, 10, 10], time: "13:00~16:00",
    audience: "학급 대표 팀 30명", place: "도서관", purpose: "독서 문화 확산과 토론 역량 강화",
    program: "사전 독서 활동, 팀별 토론, 심사 및 시상",
    items: [{ label: "도서 구입비", unit: 12000, qty: 30, unitLabel: "권" }, { label: "시상품", unit: 10000, qty: 10, unitLabel: "개" }, { label: "간식비", unit: 3000, qty: 30, unitLabel: "명" }],
    schedule: [["13:00~13:20", "개회 및 토론 방법 안내"], ["13:20~14:40", "팀별 예선 토론"], ["14:50~15:40", "결선 토론"], ["15:40~16:00", "심사 결과 발표 및 시상"]],
    instructor: { affil: "지역 독서교육협회", hours: 3, rate: 80000, trip: 0 },
    feeTitle: "토론 지도 강사 수당 지급 품의", fund: FUND, actual: "30명",
    achievement: "10개 팀이 예선과 결선 토론에 참가하였고, 참가 학생의 독서량이 행사 전보다 늘었다고 응답함.",
    improvement: "토론 심사 기준표를 사전에 공개하여 공정성을 높일 필요가 있음.", ratio: 0.96,
  },
  sci24: {
    key: "sci24", subject: "과학 탐구 대회", year: 2024, dept: "교과연구부", date: [2024, 11, 8], time: "09:00~12:30",
    audience: "1~2학년 희망 학생 60명", place: "과학실", purpose: "탐구 활동을 통한 과학적 사고력과 실험 설계 능력 신장",
    program: "주제별 탐구 설계, 실험 수행, 결과 발표",
    items: [{ label: "실험 재료비", unit: 15000, qty: 20, unitLabel: "모둠" }, { label: "시상품", unit: 10000, qty: 9, unitLabel: "개" }],
    instructor: { affil: "지역 과학교육센터", hours: 3, rate: 90000, trip: 20000 },
    feeTitle: "외부 강사 수당 지급 품의", fund: FUND, actual: "57명",
    achievement: "학생 57명이 19개 모둠으로 참가하여 탐구 보고서를 제출하였음.",
    improvement: "실험 안전 교육을 대회 전에 별도 시간으로 편성할 필요가 있음.", ratio: 0.93,
  },
  club24: {
    key: "club24", subject: "동아리 발표회", year: 2024, dept: "학생자치부", date: [2024, 12, 6], time: "13:00~16:00",
    audience: "동아리 학생 120명", place: "대강당", purpose: "동아리 활동 성과 공유와 학생 자치 역량 강화",
    program: "동아리별 공연 및 전시, 우수 동아리 시상",
    items: [{ label: "무대 설치 및 음향", unit: 300000, qty: 1, unitLabel: "식" }, { label: "시상품", unit: 20000, qty: 6, unitLabel: "개" }],
    instructor: { affil: "외부 심사위원", hours: 3, rate: 60000, trip: 0 },
    feeTitle: "외부 강사 수당 지급 품의", fund: FUND, actual: "118명",
    achievement: "16개 동아리가 공연과 전시를 선보였고, 학부모와 학생이 함께 관람하였음.",
    improvement: "발표 순서 조정과 리허설 시간을 확보하여 진행의 매끄러움을 높일 필요가 있음.", ratio: 0.98,
  },
  club25: {
    key: "club25", subject: "동아리 발표회", year: 2025, dept: "학생자치부", date: [2025, 11, 14], time: "13:00~16:00",
    audience: "동아리 학생 130명", place: "대강당", purpose: "동아리 활동 성과 공유와 학생 자치 역량 강화",
    program: "동아리별 공연 및 전시, 심사 및 시상",
    items: [{ label: "무대 설치 및 음향", unit: 300000, qty: 1, unitLabel: "식" }, { label: "시상품", unit: 20000, qty: 8, unitLabel: "개" }, { label: "심사위원 수당", unit: 60000, qty: 3, unitLabel: "명" }],
    instructor: { affil: "외부 심사위원", hours: 3, rate: 60000, trip: 0 },
    feeTitle: "외부 심사위원 수당 지급 품의", fund: FUND, actual: "126명",
    achievement: "17개 동아리가 참여하였고, 외부 심사위원 3명이 심사하여 우수 동아리를 선정함.",
    improvement: "관람 학생의 참여를 높이기 위해 현장 투표 방식을 도입할 필요가 있음.", ratio: 0.97,
  },
  parent25: {
    key: "parent25", subject: "학부모 연수", year: 2025, dept: "교육과정부", date: [2025, 4, 18], time: "15:00~17:00",
    audience: "학부모 80명", place: "다목적실", purpose: "교육과정 이해와 자녀 진로 지도 역량 강화",
    program: "교육과정 설명, 외부 강사 특강, 질의응답",
    items: [{ label: "강사 수당", unit: 100000, qty: 2, unitLabel: "시간" }, { label: "자료집 인쇄", unit: 2000, qty: 80, unitLabel: "부" }, { label: "다과비", unit: 3000, qty: 80, unitLabel: "명" }],
    instructor: { affil: "지역 교육지원기관", hours: 2, rate: 100000, trip: 30000 },
    feeTitle: "학부모 연수 강사 수당 지급 품의", fund: FUND, actual: "73명",
    achievement: "학부모 73명이 참석하였고, 연수 후 만족도 조사에서 자녀 진로 지도에 도움이 되었다는 응답이 많았음.",
    improvement: "맞벌이 학부모를 위해 저녁 시간대 운영이나 온라인 자료 공유를 검토할 필요가 있음.", ratio: 0.94,
  },
  sport24: {
    key: "sport24", subject: "체육 대회", year: 2024, dept: "학생자치부", date: [2024, 10, 4], time: "09:00~15:00",
    audience: "전교생 510명", place: "운동장", purpose: "학급 단합과 체력 증진",
    program: "학급 대항 구기 종목과 계주",
    items: [{ label: "시상품", unit: 15000, qty: 12, unitLabel: "개" }, { label: "음료 및 간식", unit: 2000, qty: 510, unitLabel: "명" }],
    instructor: { affil: "외부 진행 요원", hours: 5, rate: 50000, trip: 0 },
    feeTitle: "외부 강사 수당 지급 품의", fund: FUND, actual: "498명",
    achievement: "전교생 498명이 참여하여 학급 대항전을 안전하게 마쳤음.",
    improvement: "우천 시 대체 종목을 사전에 마련할 필요가 있음.", ratio: 0.95,
  },
  job25: {
    key: "job25", subject: "직업 체험의 날", year: 2025, dept: "진로진학부", date: [2025, 6, 13], time: "09:00~12:30",
    audience: "2학년 전체 학생 160명", place: "본관 각 교실", purpose: "직업 현장 이해와 진로 탐색 기회 확대",
    program: "분야별 직업 체험 부스 운영, 체험 소감 나누기",
    items: [{ label: "체험 재료비", unit: 5000, qty: 160, unitLabel: "명" }, { label: "강사 수당", unit: 80000, qty: 8, unitLabel: "시간" }, { label: "안내 자료 인쇄", unit: 1000, qty: 160, unitLabel: "부" }],
    schedule: [["09:00~09:30", "오리엔테이션"], ["09:30~11:30", "분야별 체험 부스 활동"], ["11:30~12:30", "체험 소감 나누기"]],
    instructor: { affil: "지역 직업체험 협력기관", hours: 8, rate: 80000, trip: 40000 },
    feeTitle: "외부 전문가 강사 수당 지급 품의", fund: FUND, actual: "158명",
    achievement: "2학년 학생 158명이 8개 분야 부스에 참여하였음.",
    improvement: "인기 부스에 학생이 몰려 인원 배분 기준을 사전에 안내할 필요가 있음.", ratio: 0.96,
  },
  essay24: {
    key: "essay24", subject: "논술 교실", year: 2024, dept: "교육과정부", date: [2024, 9, 4], time: "16:00~18:00",
    audience: "3학년 희망 학생 25명", place: "인문학 교실", purpose: "논리적 글쓰기 능력 신장과 대입 논술 대비",
    program: "논제 분석, 글쓰기 실습, 첨삭 지도",
    items: [{ label: "강사 수당", unit: 70000, qty: 10, unitLabel: "시간" }],
    instructor: { affil: "지역 교육지원기관", hours: 10, rate: 70000, trip: 0 },
    feeTitle: "외부 강사 수당 지급 품의", fund: FUND, actual: "23명",
    achievement: "학생 23명이 매주 글쓰기 과제를 제출하고 첨삭을 받았음.",
    improvement: "첨삭 인원이 많아 강사 보조 인력 확보가 필요함.", ratio: 1,
  },
};

const NO_BODY = new Set(["sport24", "essay24"]);
const PLAN_ORDER = ["code24", "code25", "career24", "career25", "read24", "read25", "sci24", "club24", "club25", "parent25", "sport24", "job25", "essay24"];

function planDoc(e: EventSpec, n: number, docNumberSerial: number): AuthoredDoc {
  const y = e.year;
  const base = {
    id: docId(n), schoolYear: y, typeId: "event-plan", department: e.dept, producedOn: shiftedIso(e, -21),
    fields: [YEAR_FIELD, SUBJECT_FIELD, f("datetime", "datetime", "일시"), f("audience", "count", "대상"), f("place", "text", "장소"), f("budget", "amount", "소요 예산")],
    title: `{{schoolYear|${y}}}학년도 {{subject|${e.subject}}} 운영 계획`,
  };
  if (NO_BODY.has(e.key)) return { ...base, docNumber: `${e.dept}-${docNumberSerial}`, body: null };
  const sum = won(total(e.items));
  const lines = [
    `목적: ${e.purpose}`,
    `일시: {{datetime|${dateText(e)}}}`,
    `대상: {{audience|${e.audience}}}`,
    `장소: {{place|${e.place}}}`,
    `주요 활동: ${e.program}`,
    `소요 예산: {{budget|${sum}}}`,
  ];
  const body: AuthoredBlock[] = [
    `1. 관련: {{schoolYear|${y}}}학년도 학교교육계획`,
    `2. {{subject|${e.subject}}} 운영을 다음과 같이 추진하고자 합니다.`,
    ...lines.map((l, i) => `  ${LETTERS[i]}. ${l}`),
    { table: [
      [{ text: "항목", header: true }, { text: "산출 내역", header: true }, { text: "금액", header: true }],
      ...e.items.map((i) => [i.label, calc(i), won(itemAmount(i))]),
      [{ text: "합계", colSpan: 2 }, `{{budget|${sum}}}`],
    ] },
  ];
  if (e.schedule) {
    body.push(`  ${LETTERS[lines.length]}. 세부 일정은 다음과 같습니다.`);
    body.push({ table: [[{ text: "시간", header: true }, { text: "활동 내용", header: true }], ...e.schedule.map(([t, c]) => [t, c])] });
  }
  body.push(`  ${LETTERS[lines.length + (e.schedule ? 1 : 0)]}. 담당 교사: [[name]]`);
  body.push("붙임  운영 계획서 1부.  끝.");
  return { ...base, body };
}

export const eventPlans: AuthoredDoc[] = [hackathon, ...PLAN_ORDER.map((k, i) => planDoc(events[k], i + 2, 1200 + i * 7))];
