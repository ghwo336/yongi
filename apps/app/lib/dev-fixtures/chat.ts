import type { ChatHistoryItem, ConfirmCard, StoredChatEvent } from "@yongi/shared";

/** 개발 전용 대화 고정 데이터 (__DEV__ 일 때만 불린다, lib/dev-fixtures/index.ts). 서버 글을 그대로 흉내 낸다. */
const card = (patch: Partial<ConfirmCard>): ConfirmCard => ({ errandId: "e1", action: "pay", variant: "pay", say: "안내", lines: [], notes: [], ...patch });
let seq = 0;
const item = (event: ChatHistoryItem["event"]): ChatHistoryItem => {
  seq += 1;
  return { eventId: "f" + String(1000 + seq), atMs: seq, event };
};
const RATING_OPTIONS = [
  { label: "좋아", action: { do: "rate" as const, face: 3 as const } },
  { label: "그저 그래", action: { do: "rate" as const, face: 2 as const } },
  { label: "별로", action: { do: "rate" as const, face: 1 as const } },
];
const say = (text: string): StoredChatEvent => ({ type: "say", messageId: "m" + text, text });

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

const blockedCard = card({
  action: "none",
  variant: "blocked",
  say: "못 갔어용. 주문 서비스에서 합쳐서 쓸 돈이 모자라용.",
  lines: [{ label: "합쳐서 쓸 돈", value: "100,000원" }, { label: "지금까지 씀", value: "96,500원" }, { label: "이번 주문", value: "12,000원", tone: "danger", divider: false }],
  notes: [{ icon: "shield", text: "보내기 전에 마루 체인에 물어봐서 돈은 안 나갔어요", chain: true }],
  primary: { label: "한도 올리기", action: { do: "open", to: "perms/[serviceId]", id: "order" } },
});
const reserve = card({
  action: "none",
  variant: "result",
  say: "금요일 저녁 7시 근처 식당이에용. 어디로 할까용?",
  secondary: { label: "다른 곳", action: { do: "send", text: "다른 곳" } },
  options: [
    { id: "r1", icon: "reserve", title: "을지로 골목집", sub: "저녁 7시, 4명", strong: "예약금 없음", button: { label: "을지로", action: { do: "pick", optionId: "r1", text: "을지로로 해 줘" } } },
    { id: "r2", icon: "reserve", title: "성수 화로", sub: "저녁 7시 30분, 4명", strong: "예약금 20,000원", button: { label: "성수", action: { do: "pick", optionId: "r2", text: "성수로 해 줘" } } },
  ],
});

const writeCard: StoredChatEvent = {
  type: "write_card",
  card: {
    writeId: "w1",
    consentToken: "wtok1",
    expiresAtMs: 1,
    service: { id: "google-calendar", icon: "calendar", label: "구글 캘린더" },
    action: "create_event",
    say: "이 일정 만들까용?",
    fields: [
      { label: "제목", value: "웃기" },
      { label: "날짜", value: "12월 12일 (토) 하루종일" },
    ],
    foot: "구글 캘린더에 만들어요",
  },
};
const writeResult = (patch: Record<string, unknown>): StoredChatEvent => ({ type: "write_result", result: { writeId: "w1", state: "sent", atMs: Date.now(), ...patch } }) as StoredChatEvent;
const writeAsk = () => [item({ type: "user", text: "12월 12일에 하루종일 웃기 추가해줘" }), item(writeCard)];
const scopeCard: StoredChatEvent = {
  type: "connect_card",
  card: { cardId: "c1", reason: "scope", serviceId: "google-calendar", say: "일정을 만들려면 권한이 더 필요해용.", lines: [{ label: "더 받는 권한", value: "일정 만들기" }], primaryLabel: "권한 더 주기", secondaryLabel: "다음에", level: "read_write" },
} as StoredChatEvent;

export type ChatScenario = { history: ChatHistoryItem[]; /** 화면이 뜬 뒤 스트림으로 오는 사건 (ms 뒤) */ stream?: { afterMs: number; event: StoredChatEvent }[] };

export function chatScenario(name: string): ChatScenario {
  seq = 0;
  const base = [item({ type: "user", text: "내일 오후 5시까지 부산 가는 열차 알아봐 줘" }), item(confirm(pick))];
  const picked = [...base, item({ type: "user", text: "14:00 열차 일반실로 해 줘" }), item(say("오후 5시까지 부산에 도착하는 열차 카드에서 골라주세용."))];
  const mixed: ChatHistoryItem[] = [
    item({ type: "user", text: "금요일 저녁에 팀 송년회 식당 잡아 줘" }),
    item(say("어떤 분위기가 좋을까용?")),
    item({ type: "ask_card", options: [{ id: "a1", title: "조용한 곳", sub: "대화하기 좋아요", button: { label: "조용한 곳", action: { do: "send", text: "조용한 곳으로" } } }, { id: "a2", title: "북적이는 곳", button: { label: "북적이는 곳", action: { do: "send", text: "북적이는 곳으로" } } }] }),
    item({ type: "user", text: "조용한 곳으로" }),
    item(confirm(reserve)),
    item({ type: "user", text: "다른 곳은 없어?" }),
    item(confirm(blockedCard)),
    item({ type: "live_card", live: { errandId: "e1", state: "waiting", icon: "order", title: "점심 들고 오는 중", sub: "주문 서비스, 9,500원", startedAtMs: Date.now() - 95000, checks: [{ state: "pass", text: "가게가 받음" }, { state: "wait", text: "만드는 중" }, { state: "todo", text: "도착" }] } }),
    item({ type: "result", errandId: "e1", text: "도착했어용! 김밥 2줄, 어묵 받았어용.", receipt: true }),
    item(confirm(trainConfirm)),
  ];
  // `mixed:3-7`: 섞인 대화의 3번째부터 7번째 앞까지 (위로 쓸어 올린 자리를 찍는다)
  const range = /^mixed:(\d+)-(\d+)$/.exec(name);
  if (range) return { history: mixed.slice(Number(range[1]), Number(range[2])) };
  switch (name) {
    case "mixed":
      return { history: mixed };
    case "write-asking":
      return { history: writeAsk() };
    case "write-sent":
      return { history: [...writeAsk(), item(writeResult({ state: "sent" }))] };
    case "write-failed":
      return { history: [...writeAsk(), item(writeResult({ state: "failed", errorText: "못 만들었어요. 구글 캘린더가 받지 않았어요.", consentToken: "wtok2" }))] };
    case "write-unknown":
      return { history: [...writeAsk(), item(writeResult({ state: "unknown", consentToken: "wtok3" }))] };
    case "write-scope":
      return { history: [item({ type: "user", text: "12월 12일에 하루종일 웃기 추가해줘" }), item(scopeCard)] };
    case "order-done":
      // 끝난 주문 (OrderDone 보드): 끝 진행 카드, 다녀옴 말풍선, 평가 말풍선
      return {
        history: [
          item({ type: "user", text: "점심 늘 먹던 걸로 시켜 줘" }),
          item({ type: "live_card", live: { errandId: "e1", state: "done", icon: "order", title: "점심 도착", sub: "주문 서비스, 9,500원", doneText: "다녀옴" } }),
          item({ type: "result", errandId: "e1", text: "도착했어용! 김밥 2줄, 어묵 받았어용.", receipt: true }),
          item({ type: "rating", errandId: "e1", say: "어땠어용?", options: RATING_OPTIONS }),
        ],
      };
    case "train-live":
      return { history: base, stream: [{ afterMs: 2000, event: say("오후 5시까지 부산에 도착하는 열차 카드에서 골라주세용.") }, { afterMs: 2600, event: confirm(trainConfirm) }] };
    case "train-static":
    default:
      return { history: [...picked, item(confirm(trainConfirm))] };
  }
}
