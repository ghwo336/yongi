import type { ChatHistoryItem, ConfirmCard, StoredChatEvent } from "@yongi/shared";

/** 개발 전용 대화 고정 데이터 (__DEV__ 일 때만 불린다, lib/dev-fixtures/index.ts). 서버 글을 그대로 흉내 낸다. */
const card = (patch: Partial<ConfirmCard>): ConfirmCard => ({ errandId: "e1", action: "pay", variant: "pay", say: "안내", lines: [], notes: [], ...patch });
let seq = 0;
const item = (event: ChatHistoryItem["event"]): ChatHistoryItem => {
  seq += 1;
  return { eventId: "f" + String(1000 + seq), atMs: seq, event };
};
const say = (text: string): StoredChatEvent => ({ type: "say", messageId: "m" + text.length.toString(), text });

const train = (time: string, arr: string) => ({ dep: { time, station: "서울" }, arr: { time: arr, station: "부산" }, trainType: "KTX" });
const pick = card({
  action: "none",
  variant: "result",
  say: "토요일 아침 부산 가는 열차예용. 어느 걸로 할까용?",
  mockNote: "연습 예매예요. 진짜 표가 아니에요",
  secondary: { label: "다른 날로", action: { do: "send", text: "다른 날로" } },
  options: [
    { id: "t1", train: train("13:00", "15:40"), button: { label: "13시 열차", action: { do: "pick", optionId: "t1", text: "13시 열차로 해 줘" } } },
    { id: "t2", train: train("14:00", "16:40"), button: { label: "14시 열차", action: { do: "pick", optionId: "t2", text: "14시 열차로 해 줘" } } },
    { id: "t3", train: train("15:00", "17:40"), button: { label: "15시 열차", action: { do: "pick", optionId: "t3", text: "15시 열차로 해 줘" } } },
  ],
});
export const trainConfirm = card({
  say: "표 찾았어용! 이걸로 할까용?",
  train: train("14:00", "16:40"),
  lines: [{ label: "날짜", value: "12월 5일 토요일" }, { label: "좌석", value: "일반실 1장" }, { label: "합계", value: "59,800원", tone: "strong" }],
  notes: [{ icon: "shield", text: "교통 서비스 권한 안이에요", chain: true }],
  primary: { label: "이걸로 예매", action: { do: "confirm" } },
  secondary: { label: "다른 시간", action: { do: "send", text: "다른 시간" } },
  consentToken: "tt",
  expiresAtMs: 4102444800000,
});
const confirm = (c: ConfirmCard): StoredChatEvent => ({ type: "confirm_card", card: c });

export type ChatScenario = { history: ChatHistoryItem[]; /** 화면이 뜬 뒤 스트림으로 오는 사건 (ms 뒤) */ stream?: { afterMs: number; event: StoredChatEvent }[] };

export function chatScenario(name: string): ChatScenario {
  seq = 0;
  const base = [item({ type: "user", text: "내일 오후 5시까지 부산 가는 열차 알아봐 줘" }), item(confirm(pick))];
  const picked = [...base, item({ type: "user", text: "14:00 열차 일반실로 해 줘" }), item(say("오후 5시까지 부산에 도착하는 열차 카드에서 골라주세용."))];
  switch (name) {
    case "train-live":
      return { history: base, stream: [{ afterMs: 2000, event: say("오후 5시까지 부산에 도착하는 열차 카드에서 골라주세용.") }, { afterMs: 2600, event: confirm(trainConfirm) }] };
    case "train-static":
    default:
      return { history: [...picked, item(confirm(trainConfirm))] };
  }
}
