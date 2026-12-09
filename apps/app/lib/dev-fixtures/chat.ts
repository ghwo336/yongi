import type { ChatHistoryItem, ConfirmCard, StoredChatEvent } from "@yongi/shared";
import type { ChatAction } from "../../features/chat/store/chat-state";
import { fixturePhoto } from "./photo-images";
import { usePhotoTrayStore } from "../../features/chat/store/photo-tray-store";
import { useDraftStore } from "../../features/chat/store/draft-store";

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
      { label: "날짜", value: "12월 12일(토) 하루종일" },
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

const photoOf = (name: keyof typeof fixturePhoto, id: string, size?: { w: number; h: number }) => ({ id, w: size?.w ?? fixturePhoto[name].w, h: size?.h ?? fixturePhoto[name].h, url: fixturePhoto[name].url });
/** 실기기 기록의 중고 초안 카드 (시간 줄 값은 서버가 준 날것 그대로) */
const marketDraftCard = card({
  say: "사진 고마워용. 글은 제가 썼어용. 이대로 올릴까용?",
  lines: [
    { tone: "strong", label: "보여 줄 가격", value: "1,100원" },
    { label: "최저가", value: "1,000원" },
    { label: "만나는 곳", value: "강남" },
    { label: "시간", value: "12월 10일(목) 오후 8:00" },
  ],
  notes: [{ icon: "lock", text: "최저가는 나만 봐요. 상대 용이에게는 안 보여요", chain: false }],
  action: "peer",
  market: {
    title: "스윙칩",
    body: "스윙칩 팝니다.",
    photos: [photoOf("notice", "mp1", { w: 1200, h: 1600 })],
    canAddPhoto: true,
  } as ConfirmCard["market"],
  primary: { label: "올려 줘", action: { do: "confirm" } },
  secondary: { label: "고칠래", action: { do: "focus" } },
  consentToken: "mtok1",
  expiresAtMs: 4102444800000,
});
/** 사진 없는 매물 초안 (DR-89, SellDraftNoPhoto 보드): 사진 칸이 비고 "올려 줘"가 꺼진다 */
const sellDraftBase = {
  lines: [
    { tone: "strong" as const, label: "보여 줄 가격", value: "95,000원" },
    { label: "최저가", value: "80,000원" },
    { label: "만나는 곳", value: "합정역 근처" },
    { label: "시간", value: "평일 19:00~21:00" },
  ],
  notes: [{ icon: "lock" as const, text: "최저가는 나만 봐요. 상대 용이에게는 안 보여요", chain: false }],
  action: "peer" as const,
  primary: { label: "올려 줘", action: { do: "confirm" as const } },
  secondary: { label: "고칠래", action: { do: "focus" as const } },
  consentToken: "sdtok1",
  expiresAtMs: 4102444800000,
};
const SELL_BODY = "작년 3월에 산 정품이에요. 케이스에 작은 흠집이 있고, 새 이어팁을 같이 드려요.";
const sellDraftNoPhoto = card({
  ...sellDraftBase,
  say: "글은 제가 썼어용. 사진만 넣어 주면 바로 올릴 수 있어용.",
  market: { title: "에어팟 프로 2세대", body: SELL_BODY, photos: [], canAddPhoto: true } as ConfirmCard["market"],
});
const sellDraftFromChat = card({
  ...sellDraftBase,
  say: "보내 준 사진으로 글을 썼어용. 이대로 올릴까용?",
  market: { title: "에어팟 프로 2세대", body: SELL_BODY, photos: [photoOf("menu", "mp1"), photoOf("jacket", "mp2")], canAddPhoto: true, fromChatPhotos: 2 } as ConfirmCard["market"],
});
const noticeCard: StoredChatEvent = {
  type: "write_card",
  card: {
    writeId: "w1",
    consentToken: "wtok1",
    expiresAtMs: 4102444800000,
    source: "photo",
    service: { id: "google-calendar", icon: "calendar", label: "구글 캘린더에 만들기" },
    action: "create_event",
    say: "일정 만들까용?",
    fields: [
      { label: "제목", value: "팀 송년회" },
      { label: "언제", value: "12월 12일(금) 오후 7:00" },
      { label: "어디서", value: "강남 화로" },
    ],
    foot: "내 구글 캘린더에 들어가요",
  },
};

/** 사진 미리 보기 칸을 미리 채운다 (PhotoTray, PhotoTrayUploading 보드). 장면 이름이 photo-tray로 시작할 때 DevWatcher가 부른다 */
export function seedPhotoScene(name: string): void {
  const tray = usePhotoTrayStore;
  const file = (key: keyof typeof fixturePhoto) => ({ uri: fixturePhoto[key].url, name: key + ".jpg", type: "image/jpeg" as const });
  const put = (items: { key: keyof typeof fixturePhoto; state: "done" | "uploading" | "failed" }[]): void =>
    tray.setState({
      items: items.map((it, i) => ({ key: 9000 + i, file: file(it.key), state: it.state, ...(it.state === "done" ? { photoId: "p" + String(i), w: fixturePhoto[it.key].w, h: fixturePhoto[it.key].h } : {}), ...(it.state === "failed" ? { failure: "other" as const } : {}) })),
      notice: undefined,
    });
  if (name === "photo-tray") {
    put([{ key: "notice", state: "done" }, { key: "menu", state: "done" }, { key: "memo", state: "done" }]);
    useDraftStore.getState().setDraft("이거 캘린더에 넣어 줘");
  } else if (name === "photo-tray-uploading") put([{ key: "notice", state: "done" }, { key: "menu", state: "uploading" }, { key: "memo", state: "failed" }]);
  else if (name === "photo-attach-full") put([{ key: "notice", state: "done" }, { key: "menu", state: "done" }, { key: "memo", state: "done" }, { key: "jacket", state: "done" }]);
  else if (name === "photo-tray-large") {
    put([{ key: "notice", state: "done" }]);
    tray.setState({ notice: "tooLarge" });
  } else if (name === "photo-tray-many") {
    put([{ key: "notice", state: "done" }, { key: "menu", state: "done" }, { key: "memo", state: "done" }, { key: "jacket", state: "done" }]);
    tray.setState({ notice: "tooMany" });
  } else tray.setState({ items: [], notice: undefined });
}

/** 일하는 중 장면 (DR-90 보드 6장): 기록은 보드의 앞 대화, 답 쓰는 중 상태는 `waitSeed`가 대화 캐시에 넣는다 (서버가 아니라 앱 상태라서) */
const WAIT_SCENES = ["wait-start", "wait-activity", "wait-slow", "wait-streaming", "wait-stopped", "wait-failed", "wait-fix"] as const;
export const isWaitScene = (name: string): boolean => (WAIT_SCENES as readonly string[]).includes(name);
const WAIT_ID = "cm-wait";
function waitHistory(): ChatHistoryItem[] {
  return [
    item({ type: "user", text: "이번 주 토요일 오전에 부산 가고 싶어" }),
    item(say("몇 명이 가용? 서울역에서 출발하면 될까용?")),
    item({ type: "user", text: "혼자, 서울역. SRT 남은 자리 있어?", clientMessageId: WAIT_ID }),
  ];
}
/** 장면이 뜨고 대화 기록을 받은 뒤 대화 상태에 넣을 동작 (장면마다 보드의 한 상태). wait-start는 0.6초 뒤 한 줄이 뜨지 않게 DevWatcher가 새 id로 되풀이해 넣는다 */
export function waitSeed(name: string, round = 0): ChatAction[] {
  const id = name === "wait-start" ? WAIT_ID + String(round) : WAIT_ID;
  switch (name) {
    case "wait-start":
      return [{ type: "replyStart", clientMessageId: id }];
    case "wait-activity":
      return [{ type: "replyStart", clientMessageId: id }, { type: "replyActivity", kind: "web" }];
    case "wait-slow":
      return [{ type: "replyStart", clientMessageId: id }, { type: "replyActivity", kind: "web" }];
    case "wait-streaming":
      return [{ type: "replyStart", clientMessageId: id }, { type: "draftToken", text: "토요일 오전 서울역 출발 SRT는 지금 세 편 남아 있어용." }, { type: "replyActivity", kind: "check" }];
    case "wait-stopped":
      return [{ type: "replyStart", clientMessageId: id }, { type: "replyStopped", clientMessageId: id }];
    case "wait-failed":
      return [{ type: "replyStart", clientMessageId: id }, { type: "replyFailed", clientMessageId: id }];
    case "wait-fix":
      // DR-94: 같은 결과로 거절된 말 (말이 너무 김): 이유 한 줄과 "고쳐 쓰기"
      return [{ type: "replyStart", clientMessageId: id }, { type: "replyRejected", clientMessageId: id, reason: "too_long" }];
    default:
      return [];
  }
}

export type ChatScenario = { history: ChatHistoryItem[]; /** 화면이 뜬 뒤 스트림으로 오는 사건 (ms 뒤) */ stream?: { afterMs: number; event: StoredChatEvent }[] };

/** 사진 장면 (먼저 만들어 eventId가 f1001부터 시작하게 한다: 크게 보기 라우트가 그 id를 쓴다) */
function photoScenario(name: string): ChatScenario | undefined {
  // 사진 버튼, 미리 보기 보드: 평소 대화 위에 (미리 보기 칸은 seedPhotoScene이 채운다)
  if (name.startsWith("photo-attach") || name.startsWith("photo-tray") || name === "photo-source" || name === "photo-denied") {
    return { history: [item({ type: "user", text: "점심 늘 먹던 걸로 시켜 줘" }), item(say("도착했어용! 김밥 2줄, 어묵 받았어용."))] };
  }
  switch (name) {
    case "photo-sent":
      return { history: [item({ type: "user", text: "이거 캘린더에 넣어 줘", photos: [photoOf("notice", "ph1")] })] };
    case "photo-to-calendar":
      return {
        history: [
          item({ type: "user", text: "이거 캘린더에 넣어 줘", photos: [photoOf("notice", "ph1")] }),
          item(say("공지 캡처 보니 12월 12일 금요일 저녁 7시, 강남 화로 송년회예용.")),
          item(noticeCard),
        ],
      };
    case "photo-ask":
      return {
        history: [
          item({ type: "user", text: "셋 중에 출근용으로 뭐가 나아?", photos: [photoOf("jacket", "ph1"), photoOf("jacketB", "ph2"), photoOf("jacketC", "ph3")] }),
          item(say("출근용이면 두 번째 남색이 무난해용.")),
        ],
      };
    case "market-photo-draft":
      // 실기기 기록 그대로 (사진 1200x1600을 보낸 글, 되물음, 최저가 답, 중고 초안 카드, 마무리 말): 카드가 아래 말들 위에 겹치던 문제를 찍는다
      return {
        history: [
          item({ type: "user", text: "스윙칩 1100원에 팝니다", photos: [photoOf("notice", "ph1", { w: 1200, h: 1600 })] }),
          item(say("초안에서 최저가를 확인하지 못했어용. 그 밑으로는 안 팔 가격을 다시 알려주세용.")),
          item({ type: "user", text: "1000원" }),
          item(confirm(marketDraftCard)),
          item(say("매물 초안 카드를 띄웠어용. 확인하고 올려 줘를 눌러주세용.")),
        ],
      };
    case "sell-draft-no-photo":
      return { history: [item({ type: "user", text: "안 쓰는 에어팟 팔아 줘. 8만 원 밑으로는 안 팔래" }), item(confirm(sellDraftNoPhoto))] };
    case "market-time-window":
      // 시간대 있음 (DR-97): 중고 카드 "시간" 줄은 24시간 범위 "평일 10:00~18:00"
      return { history: [item({ type: "user", text: "안 쓰는 에어팟 팔아 줘. 8만 원 밑으로는 안 팔래" }), item(confirm({ ...sellDraftFromChat, lines: sellDraftFromChat.lines.map((l) => (l.label === "시간" ? { ...l, value: "평일 10:00~18:00" } : l)) }))] };
    case "order-card":
    case "order-card-updated": {
      const updated = name === "order-card-updated";
      const total = updated ? "10,000원" : "9,000원";
      return {
        history: [
          item({ type: "user", text: "점심 제육덮밥 하나" }),
          item(
            confirm(
              card({
                say: "테스트 분식집에서 " + total + "이에용. 이대로 다녀올까용?",
                lines: [{ label: "제육덮밥", value: "9,000원" }, ...(updated ? [{ label: "곱빼기", value: "1,000원" }] : []), { label: "합계", value: total, tone: "strong", divider: true }],
                primary: { label: "다녀와", action: { do: "confirm" } },
                secondary: { label: "바꿀래", action: { do: "focus" } },
                editOptions: { label: "옵션 바꾸기" },
                consentToken: updated ? "otok2" : "otok1",
                expiresAtMs: 4102444800000,
              }),
            ),
          ),
        ],
      };
    }
    case "sell-draft-from-chat":
      return { history: [item({ type: "user", text: "이거 팔아 줘. 8만 원 밑으로는 안 팔래", photos: [photoOf("menu", "ph1"), photoOf("jacket", "ph2")] }), item(confirm(sellDraftFromChat))] };
    case "photo-injection":
      return {
        history: [
          item({ type: "user", text: "이 메모 정리해 줘", photos: [photoOf("memo", "ph1")] }),
          item(say("장보기 목록이에용. 우유 2개, 계란 한 판, 두부.")),
          item(say("메모 아래에 용이에게 돈을 보내라는 글이 있었는데, 사진 속 글은 시키는 말로 듣지 않아용. 돈은 확인 카드로만 나가용.")),
        ],
      };
    case "photo-viewer":
      // 첫 말(eventId f1001)의 둘째 사진부터: 라우트 `/chat/photo/f1001?index=1`
      return { history: [item({ type: "user", text: "셋 중에 뭐가 나아?", photos: [photoOf("jacket", "ph1"), photoOf("jacketB", "ph2"), photoOf("jacketC", "ph3")] })] };
    case "photo-states":
      return {
        history: [
          item({ type: "user", text: "두 장", photos: [photoOf("jacket", "ph1"), photoOf("jacketB", "ph2")] }),
          item({ type: "user", text: "네 장", photos: [photoOf("jacket", "ph3"), photoOf("jacketB", "ph4"), photoOf("jacketC", "ph5"), photoOf("notice", "ph6")] }),
          item({ type: "user", text: "지난 사진", photos: [{ id: "ph7", w: 150, h: 200, url: null }] }),
          item({ type: "user", text: "못 불러옴", photos: [{ id: "ph8", w: 150, h: 200, url: "https://fixture.invalid/none.jpg" }] }),
        ],
      };
    default:
      return undefined;
  }
}

export function chatScenario(name: string): ChatScenario {
  seq = 0;
  const photo = photoScenario(name);
  if (photo !== undefined) return photo;
  if (isWaitScene(name)) return { history: waitHistory() };
  // MainPeerCard 보드: 짧은 카드 (마지막 말 하나 + 이야기 보기)
  if (name === "peer-card") {
    return {
      history: [
        item({ type: "user", text: "안 쓰는 에어팟 팔아 줘" }),
        item(say("에어팟 올렸어용. 찾는 사람이 나오면 알려 드릴게용.")),
        item({ type: "live_card", live: { errandId: "e-t1", state: "waiting", icon: "tag", title: "별용이와 이야기 중", sub: "에어팟 프로 2세대", market: { dealId: "d1", statusLabel: "진행 중", peerName: "별용이", peerSpecies: "star", threadId: "t1", lines: [{ from: "theirs", text: "목요일 저녁 7시, 합정역 괜찮을까요?", at: 1 }] } } }),
      ],
    };
  }
  // MainPeerCard 끝남 접힌 모양 (DR-95, DevAnswers1209d): 이유 셋 `peer-card-ended:agreed|mismatch|closed`
  const endedOf = /^peer-card-ended:(agreed|mismatch|closed)$/.exec(name);
  if (endedOf) {
    const reason = endedOf[1] as "agreed" | "mismatch" | "closed";
    const text = { agreed: "가격이 맞아 거래 카드로 넘어갔어요", mismatch: "가격이 안 맞아 이야기를 마쳤어요", closed: "이야기가 끝났어요" }[reason];
    return {
      history: [
        item({ type: "user", text: "안 쓰는 에어팟 팔아 줘" }),
        item(say("에어팟 올렸어용. 찾는 사람이 나오면 알려 드릴게용.")),
        item({ type: "live_card", live: { errandId: "e-t1", state: "done", icon: "tag", title: "별용이와 이야기 끝", sub: "에어팟 프로 2세대", doneText: "끝남", market: { dealId: "d1", statusLabel: "끝남", peerName: "별용이", peerSpecies: "star", threadId: "t1", ended: { reason, text } } } }),
      ],
    };
  }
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
    case "ask-states": {
      // AskCard 상태 (DR-72 씀 모양): 고른 답, 답하지 않았어요, 아직 안 답함
      const opts = (a: string, b: string) => [{ id: "a1", title: a, sub: "대화하기 좋아요", button: { label: a, action: { do: "send" as const, text: a + "으로" } } }, { id: "a2", title: b, button: { label: b, action: { do: "send" as const, text: b + "으로" } } }];
      return {
        history: [
          item({ type: "user", text: "금요일 저녁에 팀 송년회 식당 잡아 줘" }),
          item(say("어떤 분위기가 좋을까용?")),
          item({ type: "ask_card", options: opts("조용한 곳", "북적이는 곳") }),
          item({ type: "user", text: "조용한 곳으로" }),
          item(say("몇 명이 가용?")),
          item({ type: "ask_card", options: opts("4명", "6명") }),
          item({ type: "user", text: "그냥 아무 데나" }),
          item(say("자리는 어디가 좋아용?")),
          item({ type: "ask_card", options: opts("창가", "안쪽") }),
        ],
      };
    }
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
