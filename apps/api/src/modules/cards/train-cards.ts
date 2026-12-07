import type { ConfirmCard, FactLine, Train } from "@yongi/shared";
import { AppError, formatKstDate, formatWon, kstDateToMs, kstParts, kstWeekdayName } from "@yongi/shared";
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

/** 연습 예매 표시 글 (TrainPick 보드, 흰 판 맨 위). 서버가 목 서비스일 때만 보낸다 (train.md). */
export const TRAIN_MOCK_NOTE = "연습 예매예요. 진짜 표가 아니에요";

/** 후보 열차 하나 (연결이 준 값만: 시각은 ms, 글은 서버가 만든다). */
export type TrainPickCandidate = { id: string; depStation: string; arrStation: string; trainType: string; depAtMs: number; arrAtMs: number };

/** "08:00" (KST 24시간, TrainLeg 시각 글). */
export function trainHm(ms: number): string {
  const p = kstParts(ms);
  return String(p.hour).padStart(2, "0") + ":" + String(p.minute).padStart(2, "0");
}

/**
 * 열차 후보 카드 (TrainPick 보드): 토큰 없음, 돈은 안 나간다. 줄을 누르면 `pick`, 줄 글은 "08:00 열차로 해 줘".
 * 보조 버튼은 "다른 날로" 하나 (글을 보낸다). 목 서비스면 맨 위 `mockNote`.
 */
export function trainOptionsCard(input: { errandId: string; candidates: readonly TrainPickCandidate[]; mock: boolean }): ConfirmCard {
  const first = input.candidates[0];
  if (first === undefined) throw new AppError("VALIDATION", "고를 수 있는 열차가 없다");
  return {
    errandId: input.errandId,
    action: "none",
    variant: "suggest",
    say: formatKstDate(first.depAtMs) + " " + kstWeekdayName(first.depAtMs) + "요일 " + first.arrStation + " 가는 열차예용. 어느 걸로 할까용?",
    lines: [],
    notes: [],
    options: input.candidates.map((c) => ({
      id: c.id,
      train: { dep: { time: trainHm(c.depAtMs), station: c.depStation }, arr: { time: trainHm(c.arrAtMs), station: c.arrStation }, trainType: c.trainType },
      button: { label: c.depStation + " " + trainHm(c.depAtMs) + " 출발", action: { do: "pick" as const, optionId: c.id, text: trainHm(c.depAtMs) + " 열차로 해 줘" } },
    })),
    secondary: { label: "다른 날로", action: { do: "send", text: "다른 날로 찾아 줘" } },
    ...(input.mock ? { mockNote: TRAIN_MOCK_NOTE } : {}),
  };
}
