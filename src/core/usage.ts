// Local usage record. Never contains request text or draft text.
// A draft made from the default template has docId `template:${typeId}`.
// 자동 교체를 실행하지 않은 초안은 autoApplied와 autoDiscarded가 0이다.
export type UsageEvent =
  | {
      type: "search";
      at: string;
      mode: "semantic" | "keyword";
      resultCount: number;
      topLevel: "high" | "medium" | "none";
    }
  | { type: "typePick"; at: string; typeId: string } // a type chosen after a search found nothing; the query is not kept
  | {
      type: "draft";
      at: string;
      docId: string;
      typeId: string;
      missing: number;
      leftover: number;
      autoApplied: number;
      autoDiscarded: number;
    }
  | {
      type: "copy";
      at: string;
      kind: "body" | "prompt";
      missing: number;
      leftover: number;
      elapsedMs: number | null;
    }
  | { type: "feedback"; at: string; docId: string; helpful: boolean };
