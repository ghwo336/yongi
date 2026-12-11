import { describe, expect, it } from "vitest";
import {
  AgentViewSchema,
  ConnectionViewSchema,
  ErrandViewSchema,
  LiveCardViewSchema,
  MeUserSchema,
  NotifySettingsSchema,
  PermsPrepareResultSchema,
  PermsViewSchema,
  ServicePermSchema,
  ServiceViewSchema,
  SuggestionViewSchema,
  WalletViewSchema,
} from "./views";
import { MarketCardPartSchema, PeerLineSchema } from "./market";
import { PeerMessageViewSchema, PeerThreadStatusSchema, PeerThreadsResponseSchema } from "./peer";

function roundTrip<T>(schema: { parse(v: unknown): T }, value: T): T {
  return schema.parse(JSON.parse(JSON.stringify(value)));
}

const perm = {
  serviceId: "order-mock",
  name: "주문",
  icon: "order" as const,
  enabled: true,
  perTxCap: "50000000000000000000000",
  periodLimit: "100000000000000000000000",
  windowSec: 604_800,
  expiresAtMs: 1_800_000_000_000,
  used: "20000000000000000000000",
  resetAtMs: 1_700_500_000_000,
  text: { until: "12월 7일까지", used: "20,000원 씀", limit: "100,000원", perTx: "한 번에 5만 원까지" },
  ratio: 0.2,
};

describe("화면 모양 왕복", () => {
  it("ErrandView (상세 포함)", () => {
    const v = {
      id: "e1", kind: "train" as const, status: "waiting_external" as const, icon: "train" as const, title: "KTX", sub: "서울 부산",
      statusTag: { label: "기다리는 중", tone: "muted" as const }, struck: false, dayLabel: "어제",
      detail: {
        headerIcon: "train" as const, subtitle: "12월 7일", steps: [{ label: "결제", at: "오후 3:05", state: "done" as const }, { label: "출발", state: "todo" as const }],
        lines: [{ label: "좌석", value: "3호차 4A" }], condition: "출발 전 취소", mockNote: "연습 예매예요",
        train: { dep: { time: "09:00", station: "서울" }, arr: { time: "11:40", station: "부산" }, trainType: "KTX" },
      },
    };
    expect(roundTrip(ErrandViewSchema, v)).toEqual(v);
  });

  it("LiveCardView (통화, 중고)", () => {
    const call = {
      errandId: "e1", state: "calling" as const, icon: "phone" as const, title: "전화 중", callRef: "c1", interject: { callRef: "c1" },
      checks: [{ state: "pass" as const, text: "AI 고지" }], handoff: { label: "내가 받을래", button: { label: "넘기기", action: { do: "handoff" as const } } },
      actions: [{ label: "그만 기다릴래", action: { do: "hangup" as const } }],
    };
    expect(roundTrip(LiveCardViewSchema, call)).toEqual(call);
    const market = {
      errandId: "e2", state: "waiting" as const, icon: "tag" as const, title: "자전거", market: { dealId: "d1", statusLabel: "진행 중", peerName: "별똥", lines: [{ from: "theirs" as const, text: "네", at: 1 }] },
    };
    expect(roundTrip(LiveCardViewSchema, market)).toEqual(market);
    // 대화 안 짧은 카드의 "이야기 보기"가 가는 이야기 (DR-88)
    const withThread = { ...market, market: { ...market.market, threadId: "t1" } };
    expect(roundTrip(LiveCardViewSchema, withThread)).toEqual(withThread);
  });

  it("Suggestion은 variant가 suggest여야 한다", () => {
    const card = { errandId: "e", action: "none" as const, variant: "suggest" as const, say: "어때요?", lines: [], notes: [] };
    expect(roundTrip(SuggestionViewSchema, { id: "s", card })).toEqual({ id: "s", card });
    expect(SuggestionViewSchema.safeParse({ id: "s", card: { ...card, variant: "pay" } }).success).toBe(false);
  });

  it("MeUser: Pick 전에는 이름과 종이 없다", () => {
    const before = { displayName: "호재", verifyDeferred: false, wakeDeferred: false };
    expect(roundTrip(MeUserSchema, before)).toEqual(before);
    const after = {
      displayName: "호재", yongiName: "꽃용이", species: "flower" as const, yongiNameForms: { subject: "꽃용이가", topic: "꽃용이는", object: "꽃용이를" },
      phoneLast4: "1234", verifyDeferred: false, wakeDeferred: true,
    };
    expect(roundTrip(MeUserSchema, after)).toEqual(after);
    expect(MeUserSchema.safeParse({ ...after, phoneLast4: "010-1234-1234" }).success).toBe(false);
  });

  it("권한: 금액 칸은 10진 정수 문자열", () => {
    expect(roundTrip(ServicePermSchema, perm)).toEqual(perm);
    expect(ServicePermSchema.safeParse({ ...perm, periodLimit: 100000 }).success).toBe(false);
    expect(ServicePermSchema.safeParse({ ...perm, used: "1.5" }).success).toBe(false);
    const view = { global: { perTxLimit: "50000000000000000000000" }, services: [perm], ended: [], paused: { chain: false, server: true } };
    expect(roundTrip(PermsViewSchema, view)).toEqual(view);
  });

  it("PermsPrepareResult: sign 또는 grant", () => {
    const sign = { next: "sign" as const, step: { sign: { mode: "request" as const, requestId: "r", title: "켜기", expiresAtMs: 1 }, summary: [] } };
    expect(roundTrip(PermsPrepareResultSchema, sign)).toEqual(sign);
    expect(roundTrip(PermsPrepareResultSchema, { next: "grant" })).toEqual({ next: "grant" });
    expect(PermsPrepareResultSchema.safeParse({ next: "done" }).success).toBe(false);
  });

  it("지갑, 알림, 서비스, 연결, 깨우기", () => {
    const wallet = {
      balance: "12000000000000000000000", balanceText: "12,000원", address: "0x" + "ab".repeat(20) as `0x${string}`, addressShort: "0xabab…abab",
      recent: [{ title: "김밥", at: "어제", amount: "9,000원", direction: "out" as const, txHash: ("0x" + "cd".repeat(32)) as `0x${string}` }],
      faucet: { amountText: "10,000원", afterText: "22,000원" },
    };
    expect(roundTrip(WalletViewSchema, wallet)).toEqual(wallet);
    const notify = { storeAccepted: true, done: true, failed: true, subscriptionReminder: false, quietHours: { startMin: 1320, endMin: 480 } };
    expect(roundTrip(NotifySettingsSchema, notify)).toEqual(notify);
    expect(NotifySettingsSchema.safeParse({ ...notify, quietHours: { startMin: 1440, endMin: 0 } }).success).toBe(false);
    const service = {
      id: "google-calendar", name: "구글 캘린더", desc: "일정 읽기", icon: "calendar" as const, group: "schedule" as const, groupLabel: "일정",
      connectable: true, connected: true, connectionId: "c1", disconnect: { title: "끊을까요?", lines: [{ label: "지워지는 것", value: "연결 토큰" }] },
    };
    expect(roundTrip(ServiceViewSchema, service)).toEqual(service);
    const conn = { id: "c1", serviceId: "google-calendar" as const, status: "expired" as const, level: "read_write" as const };
    expect(roundTrip(ConnectionViewSchema, conn)).toEqual(conn);
    expect(ConnectionViewSchema.safeParse({ id: "c1", serviceId: "google-calendar", status: "connected" }).success).toBe(false);
    expect(ConnectionViewSchema.safeParse({ ...conn, level: "write" }).success).toBe(false);
    const agent = { awake: false, wakeSteps: [{ id: "register" as const, label: "등록", state: "now" as const }, { id: "enroll" as const, label: "연결", state: "todo" as const }] };
    expect(roundTrip(AgentViewSchema, agent)).toEqual(agent);
  });

  it("꼬리표 있는 진행 카드 (확인하는 중, 예약 됨)와 환불된 상세의 보조 꼬리표, 돌려받음 줄", () => {
    const checking = { errandId: "e1", state: "checking" as const, icon: "order" as const, title: "점심", tag: { label: "확인하는 중", tone: "muted" as const }, note: "결제 결과를 기다리고 있어요" };
    expect(roundTrip(LiveCardViewSchema, checking)).toEqual(checking);
    const confirmed = { errandId: "e1", state: "confirmed" as const, icon: "reserve" as const, title: "강남 화로", tag: { label: "예약 됨", tone: "good" as const }, lines: [{ label: "보증금", value: "20,000원" }] };
    expect(roundTrip(LiveCardViewSchema, confirmed)).toEqual(confirmed);
    expect(LiveCardViewSchema.safeParse({ ...checking, tag: { label: "x", tone: "danger" } }).success).toBe(false);
    const refunded = ErrandViewSchema.parse({ id: "e1", kind: "reservation", status: "cancelled", icon: "reserve", title: "t", sub: "s", statusTag: { label: "취소됨", tone: "muted" }, amountTag: { label: "환불됨", tone: "muted" }, struck: false, dayLabel: "오늘", detail: { headerIcon: "reserve", subtitle: "s", steps: [], lines: [], refund: { label: "돌려받음", value: "20,000원" } } });
    expect(refunded.amountTag?.label).toBe("환불됨");
    expect(refunded.detail?.refund?.value).toBe("20,000원");
  });
});

describe("중고 카드 접기 (DR-98)", () => {
  it("LiveCardView는 itemKey와 fold가 있어도 없어도 왕복한다 (옛 앱 호환)", () => {
    const base = { errandId: "e1", state: "done" as const, icon: "tag" as const, title: "에어팟 프로 2세대" };
    expect(roundTrip(LiveCardViewSchema, base)).toEqual(base);
    const folded = { ...base, itemKey: "l1", fold: { status: "팔았어요 · 85,000원", tone: "good" as const } };
    expect(roundTrip(LiveCardViewSchema, folded)).toEqual(folded);
  });

  it("fold.deal은 true만 (거래가 살아 있는 단계 줄)", () => {
    const base = { errandId: "e1", state: "done" as const, icon: "tag" as const, title: "에어팟", itemKey: "l1" };
    expect(roundTrip(LiveCardViewSchema, { ...base, fold: { status: "팔기로 했어요", deal: true as const } }).fold).toEqual({ status: "팔기로 했어요", deal: true });
    expect(LiveCardViewSchema.safeParse({ ...base, fold: { status: "x", deal: false } }).success).toBe(false);
  });

  it("fold.status는 비면 안 되고 tone은 muted나 good만", () => {
    const base = { errandId: "e1", state: "done" as const, icon: "tag" as const, title: "에어팟" };
    expect(LiveCardViewSchema.safeParse({ ...base, itemKey: "l1", fold: { status: "" } }).success).toBe(false);
    expect(LiveCardViewSchema.safeParse({ ...base, itemKey: "l1", fold: { status: "올렸어요", tone: "danger" } }).success).toBe(false);
    expect(LiveCardViewSchema.safeParse({ ...base, itemKey: "", fold: { status: "올렸어요" } }).success).toBe(false);
  });
});

describe("중고 카드 접기 후속 (DR-103)", () => {
  const base = { errandId: "e1", state: "waiting" as const, icon: "tag" as const, title: "오늘 오후 7:00, 합정역", itemKey: "l1", fold: { status: "돈 맡겼어요 · 12월 11일(목) 합정역", deal: true as const } };

  it("LiveCardView는 thumb, big, foot을 왕복한다 (없어도 된다)", () => {
    expect(roundTrip(LiveCardViewSchema, base)).toEqual(base);
    const full = { ...base, thumb: { id: "p1", url: "https://x/p1", w: 3, h: 4 }, big: true as const, foot: "건네고 3일이 지나면 돈이 들어와요" };
    expect(roundTrip(LiveCardViewSchema, full)).toEqual(full);
    expect(LiveCardViewSchema.safeParse({ ...base, big: false }).success).toBe(false);
  });

  it("myRating은 1에서 5까지 (카드와 거래)", () => {
    expect(MarketCardPartSchema.safeParse({ myRating: 5 }).success).toBe(true);
    expect(MarketCardPartSchema.safeParse({ myRating: 0 }).success).toBe(false);
    expect(MarketCardPartSchema.safeParse({ myRating: 6 }).success).toBe(false);
  });
});

describe("중고 줄과 용이끼리 흥정 계약 (2026-12-11b, DR-109 ~ 112)", () => {
  it("ErrandView 중고 줄: 종류 꼬리표, 사진, 점 꼬리표, 내리기", () => {
    const v = {
      id: "e1", kind: "sell" as const, status: "waiting_external" as const, icon: "tag" as const, title: "마우스 MX Master 3S", sub: "물용이와 82,000원에 맞췄어요",
      amount: "82,000원", statusTag: { label: "내 확인 필요", tone: "accent" as const, shape: "pill" as const }, struck: false, dayLabel: "오늘", kindLabel: "중고 팔기",
      thumb: { id: "p1", url: "https://x/p1", w: 10, h: 10 },
      market: { side: "seller" as const, stage: "agreed" as const, needsYou: true, changedAtMs: 1, withdrawLocked: true as const },
    };
    expect(roundTrip(ErrandViewSchema, v)).toEqual(v);
    // 옛 모양 (새 칸 없음)도 그대로 읽힌다
    const { kindLabel: _k, thumb: _t, market: _m, ...old } = v;
    expect(ErrandViewSchema.parse({ ...old, statusTag: { label: "다녀옴", tone: "muted" } }).kindLabel).toBeUndefined();
  });

  it("내리기는 매물이나 구하기 하나만", () => {
    const base = { id: "e1", kind: "sell" as const, status: "waiting_external" as const, icon: "tag" as const, title: "t", sub: "s", statusTag: { label: "찾는 중", tone: "muted" as const, shape: "dot" as const }, struck: false, dayLabel: "오늘" };
    const market = { side: "seller" as const, stage: "searching" as const, needsYou: false, changedAtMs: 1 };
    expect(ErrandViewSchema.safeParse({ ...base, market: { ...market, withdraw: { listingId: "l1", title: "t를 내릴까요?", body: "b" } } }).success).toBe(true);
    expect(ErrandViewSchema.safeParse({ ...base, market: { ...market, withdraw: { listingId: "l1", wantId: "w1", title: "t", body: "b" } } }).success).toBe(false);
    expect(ErrandViewSchema.safeParse({ ...base, market: { ...market, withdraw: { title: "t", body: "b" } } }).success).toBe(false);
  });

  it("용이끼리: 흥정 중 상태, 제시가 칩, 시스템 줄 모양, 상대 찾는 중 줄", () => {
    expect(PeerThreadStatusSchema.parse("haggling")).toBe("haggling");
    const m = { id: "m1", from: "theirs" as const, text: "박스가 없어서 조금 깎아 주실 수 있나요?", atMs: 1, dayLabel: "오늘", offer: { price: "80,000원", past: true as const } };
    expect(roundTrip(PeerMessageViewSchema, m)).toEqual(m);
    const s = { id: "m2", from: "system" as const, text: "꽃용이가 85,000원을 받아들였어요", atMs: 2, dayLabel: "오늘", icon: "check" as const, tone: "good" as const };
    expect(roundTrip(PeerMessageViewSchema, s)).toEqual(s);
    const w = { errandId: "e1", kind: "sell" as const, title: "캠핑 의자 2개", sub: "중고 팔기 · 40,000원", daysLabel: "2일째", updatedAtMs: 1 };
    expect(PeerThreadsResponseSchema.parse({ threads: [], needsYou: false, waiting: [w] }).waiting).toEqual([w]);
    expect(PeerThreadsResponseSchema.parse({ threads: [], needsYou: false }).waiting).toBeUndefined();
  });

  it("중고 대화 줄의 제시가와 내리기 카드의 판 안 메모", () => {
    expect(PeerLineSchema.parse({ from: "mine", text: "90,000원은 받고 싶어요", at: 1, offer: { price: "90,000원" } }).offer?.price).toBe("90,000원");
    expect(MarketCardPartSchema.parse({ noteInside: true }).noteInside).toBe(true);
  });
});
