import type { FactLine, Train } from "@yongi/shared";
import { formatKstDate, formatWon, kstDateToMs, kstWeekdayName } from "@yongi/shared";
import { clockText } from "./subscription-cards";
import type { StoredQuote } from "./errand-record";

/**
 * 열차 카드와 상세 글 재료 (Train, TrainTicket 보드). 견적 첫 줄 글("서울 08:00 출발, 부산 10:40 도착 KTX 일반실", 줄 수 = 장수)과
 * 견적의 offerRef에 묶인 날짜(`...:2026-12-05:0800|일반실|2|1`)에서 읽는다. 읽지 못하면 undefined (카드는 견적 줄 그대로 나간다: 없는 값을 지어내지 않는다).
 */
const LINE = /^(\S+) (\d{2}:\d{2}) 출발, (\S+) (\d{2}:\d{2}) 도착 (\S+) (\S+)$/;
const REF = /:(\d{4})-(\d{2})-(\d{2}):(\d{2})(\d{2})(?:\||$)/;

export type TrainFacts = { train: Train; seatClass: string; seatCount: number; together: boolean; dateText?: string; depAtMs?: number };

export function trainFactsOf(quote: StoredQuote): TrainFacts | undefined {
  const line = quote.lines[0];
  const m = line === undefined ? null : LINE.exec(line.label);
  if (line === undefined || m === null) return undefined;
  const [, depStation, depTime, arrStation, arrTime, trainType, seatClass] = m;
  if (depStation === undefined || depTime === undefined || arrStation === undefined || arrTime === undefined || trainType === undefined || seatClass === undefined) return undefined;
  const ref = REF.exec(quote.offerRef ?? "");
  const dayMs = ref === null ? undefined : kstDateToMs(Number(ref[1]), Number(ref[2]), Number(ref[3]));
  const depAtMs = dayMs === undefined || ref === null ? undefined : dayMs + (Number(ref[4]) * 60 + Number(ref[5])) * 60_000;
  return {
    train: { dep: { time: depTime, station: depStation }, arr: { time: arrTime, station: arrStation }, trainType },
    seatClass,
    seatCount: line.qty,
    together: quote.quoteParams?.["together"] === true,
    ...(dayMs === undefined ? {} : { dateText: formatKstDate(dayMs) + " " + kstWeekdayName(dayMs) + "요일" }),
    ...(depAtMs === undefined ? {} : { depAtMs }),
  };
}

/** 확인 카드의 줄 (Train 보드): 날짜, 좌석, 합계. 합계는 굵게, 줄 위 구분선은 없다 (열차 칸 아래에 이미 있다). */
export function trainCardLines(facts: TrainFacts, totalAokrw: bigint): FactLine[] {
  return [
    ...(facts.dateText === undefined ? [] : [{ label: "날짜", value: facts.dateText }]),
    { label: "좌석", value: facts.seatClass + " " + String(facts.seatCount) + "장" + (facts.together ? ", 나란히" : "") },
    { label: "합계", value: formatWon(totalAokrw), tone: "strong" as const },
  ];
}

/** 상세 부제 (TrainTicket 보드): "12월 5일 토요일 아침 8시, 2명". */
export function trainSubtitle(facts: TrainFacts): string | undefined {
  if (facts.dateText === undefined || facts.depAtMs === undefined) return undefined;
  return facts.dateText + " " + clockText(facts.depAtMs) + ", " + String(facts.seatCount) + "명";
}

/** 내역, 상세 제목 (TrainTicket 보드): "서울 → 부산". */
export function trainTitle(facts: TrainFacts): string {
  return facts.train.dep.station + " → " + facts.train.arr.station;
}
