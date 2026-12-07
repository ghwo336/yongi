import type { ConfirmCard } from "@yongi/shared";
import { AppError, formatKstDate, kstParts, kstWeekdayName } from "@yongi/shared";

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
