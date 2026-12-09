import { describe, expect, it } from "vitest";
import { ConfirmCardSchema, CardActionSchema, OptionDetailSchema, ReceiptSchema, SignStepSchema } from "./card";
import type { CardAction, ConfirmCard } from "./card";
import { DealViewSchema, MarketTermsSchema, PeerCandidateSchema } from "./market";

function roundTrip<T>(schema: { parse(v: unknown): T }, value: T): T {
  return schema.parse(JSON.parse(JSON.stringify(value)));
}

describe("CardAction 왕복 (do 종류마다 하나)", () => {
  const samples: CardAction[] = [
    { do: "confirm" },
    { do: "decline" },
    { do: "focus" },
    { do: "send", text: "다시 찾아줘" },
    { do: "open", to: "grant/[serviceId]", id: "order-mock" },
    { do: "accept" },
    { do: "dismiss" },
    { do: "hangup" },
    { do: "handoff" },
    { do: "dial", number: "02-123-4567" },
    { do: "answer", optionId: "yes" },
    { do: "connect", serviceId: "google-calendar" },
    { do: "pick", optionId: "o1", text: "11시 걸로" },
    { do: "rate", face: 3 },
    { do: "market", op: "rate", dealId: "d1", stars: 5 },
    { do: "resume" },
    { do: "unpause" },
    { do: "cancel" },
  ];
  for (const sample of samples) {
    it(sample.do, () => expect(roundTrip(CardActionSchema, sample)).toEqual(sample));
  }
  it("열여덟 종류를 다 덮었다", () => expect(new Set(samples.map((s) => s.do)).size).toBe(18));
  it("모르는 동작, 목적지, 별점은 거절", () => {
    expect(CardActionSchema.safeParse({ do: "transfer" }).success).toBe(false);
    expect(CardActionSchema.safeParse({ do: "open", to: "settings" }).success).toBe(false);
    expect(CardActionSchema.safeParse({ do: "rate", face: 4 }).success).toBe(false);
    expect(CardActionSchema.safeParse({ do: "market", op: "rate", stars: 6 }).success).toBe(false);
  });
});

describe("ConfirmCard", () => {
  const card: ConfirmCard = {
    errandId: "e1",
    action: "pay",
    variant: "pay",
    say: "이대로 주문할까요?",
    offer: { title: "김밥", sub: "2줄", price: "9,000원", icon: "order" },
    lines: [{ label: "합계", value: "9,000원", tone: "strong", divider: true }],
    notes: [{ icon: "shield", text: "한도 안이에요", chain: true }],
    primary: { label: "주문할래", action: { do: "confirm" } },
    secondary: { label: "그만둘래", action: { do: "decline" } },
    order: "primary-first",
    consentToken: "tok",
    expiresAtMs: 1_700_000_000_000,
  };

  it("왕복", () => expect(roundTrip(ConfirmCardSchema, card)).toEqual(card));

  it("고르는 카드: primary 없이 options + secondary", () => {
    const pick: ConfirmCard = {
      errandId: "e2",
      action: "none",
      variant: "suggest",
      say: "어느 걸로 할까요?",
      lines: [],
      notes: [],
      options: [{ id: "a", title: "11:00", button: { label: "이걸로", action: { do: "pick", optionId: "a", text: "11:00" } } }],
      secondary: { label: "다음에", action: { do: "dismiss" } },
    };
    expect(roundTrip(ConfirmCardSchema, pick)).toEqual(pick);
  });

  it("action이 none인 카드에 확인 토큰이 있으면 거절", () => {
    expect(ConfirmCardSchema.safeParse({ ...card, action: "none" }).success).toBe(false);
  });

  it("모르는 아이콘 이름은 거절", () => {
    expect(ConfirmCardSchema.safeParse({ ...card, offer: { title: "x", icon: "sparkle" } }).success).toBe(false);
  });
});

describe("서명 단계와 영수증", () => {
  it("SignStep, Receipt 왕복", () => {
    const step = {
      sign: { mode: "request" as const, requestId: "r", title: "결제", expiresAtMs: 1 },
      summary: [{ label: "금액", value: "9,000원" }],
    };
    expect(roundTrip(SignStepSchema, step)).toEqual(step);
    const receipt = {
      kind: "pay" as const,
      amount: "9,000원",
      title: "김밥",
      proofs: ["마루 체인에 기록됨"],
      fromText: "내 지갑 0x9c2e…41ab",
      toText: "가게",
      atText: "12월 7일 오후 3:05",
      txHashShort: "0xab12…cd34",
      explorerUrl: "https://example.test/tx/0x1",
    };
    expect(roundTrip(ReceiptSchema, receipt)).toEqual(receipt);
  });
});

describe("중고 타입", () => {
  it("상대에게 보이는 것은 용이 이름, 종, 평판뿐 (실명, 번호, 주소 칸이 없다)", () => {
    const peer = { peerRef: "pr_abc", yongiName: "별똥", species: "star" as const, reputation: { deals: 0, stars: null, noShows: 0, verified: true } };
    const parsed = PeerCandidateSchema.parse({ ...peer, realName: "홍길동", phone: "010", wallet: "0x1" });
    expect(Object.keys(parsed).sort()).toEqual(["peerRef", "reputation", "species", "yongiName"]);
  });

  it("DealView 왕복", () => {
    const deal = {
      id: "d1",
      role: "buyer" as const,
      status: "proposed" as const,
      listing: {
        id: "l1", errandId: "e1", title: "자전거", body: "상태 좋음", photos: [{ id: "p1", url: "https://x.test/p1", w: 800, h: 600 }],
        priceShown: "50,000원", area: "성수동", slots: ["토 오후"], status: "matched" as const,
      },
      peer: { yongiName: "별똥", species: "star" as const, reputation: { deals: 3, stars: 4.5, noShows: 0, verified: true } },
      peerRef: "pr_abc",
      errandId: "e_buy",
      price: "45,000원",
      meetAt: 1_700_000_000_000,
      place: "성수역 1번 출구",
      lines: [{ from: "mine" as const, text: "40,000원 어때요?", at: 1 }],
    };
    expect(roundTrip(DealViewSchema, deal)).toEqual(deal);
  });

  it("MarketTerms는 bigint 금액 (10^24 이상)", () => {
    const terms = MarketTermsSchema.parse({
      errandRef: "0x" + "11".repeat(32),
      seller: "0x" + "22".repeat(20),
      amountAokrw: 10n ** 24n + 1n,
      shipBy: 1_700_000_000,
      listingHash: "0x" + "33".repeat(32),
    });
    expect(terms.amountAokrw).toBe(10n ** 24n + 1n);
    expect(MarketTermsSchema.safeParse({ ...terms, amountAokrw: 1 }).success).toBe(false);
  });

  it("취소 카드의 noRefund: 환불 기한이 지난 모양 (제목, 설명, 못 돌려받는 돈 줄)", () => {
    const late = ConfirmCardSchema.parse({
      errandId: "e1",
      action: "cancel",
      variant: "pay",
      noRefund: true,
      title: "지금 취소하면",
      say: "취소 기한이 지나서 보증금 20,000원은 돌려받지 못해요.",
      lines: [{ label: "못 돌려받는 돈", value: "20,000원" }],
      notes: [],
      primary: { label: "그래도 취소", action: { do: "cancel" } },
      secondary: { label: "안 할래요", action: { do: "dismiss" } },
      consentToken: "tok",
      expiresAtMs: 1,
    });
    expect(late.noRefund).toBe(true);
  });
});

describe("OptionDetailSchema (DR-63 세부 시트)", () => {
  const pick = { do: "pick" as const, optionId: "o1", text: "09:00 열차 특실로 해 줘", seatClass: "특실" };
  it("열차: 등급마다 pick 버튼(seatClass)과 처음 고른 등급", () => {
    const detail = {
      kind: "train" as const, title: "KTX", sub: "토요일 06:10 → 08:50", rows: [{ label: "소요", value: "2시간 40분" }],
      choices: [{ id: "특실", label: "특실", price: "70,000원", available: true, button: { label: "특실로 정하기", action: pick } }],
      chosen: "특실",
    };
    expect(OptionDetailSchema.parse(JSON.parse(JSON.stringify(detail)))).toEqual(detail);
  });
  it("식당: 줄과 버튼 하나", () => {
    const detail = { kind: "reserve" as const, title: "강남 화로", rows: [{ label: "보증금", value: "20,000원" }], button: { label: "이 가게로 정하기", action: { do: "pick" as const, optionId: "o1", text: "강남 화로로 해 줘" } } };
    expect(OptionDetailSchema.parse(detail)).toEqual(detail);
    expect(OptionDetailSchema.safeParse({ ...detail, kind: "order" }).success).toBe(false); // 주문에는 baseAokrw와 options가 있어야 한다
  });
  it("식당: 시간대마다 pick 버튼(slot, 길이 제한)과 처음 고른 시간대", () => {
    const slot = { do: "pick" as const, optionId: "o1", text: "강남 화로 7:00로 해 줘", slot: "19:00" };
    const detail = {
      kind: "reserve" as const, title: "강남 화로", rows: [], slotsLabel: "금요일 빈 시간",
      button: { label: "이 가게로 정하기", action: { do: "pick" as const, optionId: "o1", text: "강남 화로로 해 줘" } },
      slots: [{ id: "19:00", label: "7:00", button: { label: "7:00로 예약하기", action: slot } }],
      chosen: "19:00",
    };
    expect(OptionDetailSchema.parse(JSON.parse(JSON.stringify(detail)))).toEqual(detail);
    expect(OptionDetailSchema.safeParse({ ...detail, slots: [{ id: "", label: "7:00", button: detail.slots[0]?.button }] }).success).toBe(false);
    expect(OptionDetailSchema.safeParse({ ...detail, slots: [{ id: "가".repeat(21), label: "7:00", button: detail.slots[0]?.button }] }).success).toBe(false);
    expect(CardActionSchema.safeParse({ ...slot, slot: "" }).success).toBe(false);
    expect(CardActionSchema.safeParse({ ...slot, slot: "가".repeat(21) }).success).toBe(false);
  });
});

describe("OptionDetailSchema 주문 시트 (DR-70)", () => {
  const detail = {
    kind: "order" as const, title: "제육덮밥", sub: "9,000원", rows: [], baseAokrw: "9000000000000000000000",
    options: [
      { id: "extra", label: "곱빼기", price: "+1,000원", amountAokrw: "1000000000000000000000", checked: true, available: true },
      { id: "egg", label: "계란후라이", price: "+1,000원", amountAokrw: "1000000000000000000000", checked: false, available: true },
    ],
  };
  it("값은 10진 정수 문자열이고 JSON 왕복이 같다", () => {
    expect(OptionDetailSchema.parse(JSON.parse(JSON.stringify(detail)))).toEqual(detail);
    expect(OptionDetailSchema.safeParse({ ...detail, baseAokrw: "9000.5" }).success).toBe(false);
    expect(OptionDetailSchema.safeParse({ ...detail, baseAokrw: "-1" }).success).toBe(false);
    expect(OptionDetailSchema.safeParse({ ...detail, options: [{ ...detail.options[0], amountAokrw: "01" }] }).success).toBe(false);
    expect(OptionDetailSchema.safeParse({ ...detail, options: [{ ...detail.options[0], id: "" }] }).success).toBe(false);
  });
});

describe("주문 옵션 바꾸기 길 (DR-70)", () => {
  it("확인 카드의 글자 버튼 editOptions는 있어도 없어도 된다", () => {
    const base = { errandId: "e1", action: "pay" as const, variant: "pay" as const, say: "담을까용?", lines: [], notes: [], consentToken: "t", expiresAtMs: 1 };
    expect(ConfirmCardSchema.safeParse(base).success).toBe(true);
    expect(ConfirmCardSchema.parse({ ...base, editOptions: { label: "옵션 바꾸기" } }).editOptions).toEqual({ label: "옵션 바꾸기" });
    expect(ConfirmCardSchema.safeParse({ ...base, editOptions: {} }).success).toBe(false);
  });

  it("hasOptions는 선택이고 불리언만 받는다 (DR-101)", () => {
    const base = { errandId: "e1", action: "pay" as const, variant: "pay" as const, say: "담을까용?", lines: [], notes: [], consentToken: "t", expiresAtMs: 1 };
    expect(ConfirmCardSchema.parse({ ...base, hasOptions: false }).hasOptions).toBe(false);
    expect(ConfirmCardSchema.parse(base).hasOptions).toBeUndefined();
    expect(ConfirmCardSchema.safeParse({ ...base, hasOptions: "no" }).success).toBe(false);
  });
});

describe("ConfirmCard 중고 카드 접기 (DR-98)", () => {
  const base: ConfirmCard = { errandId: "e1", action: "peer", variant: "pay", say: "이대로 올릴까용?", lines: [], notes: [], consentToken: "t", expiresAtMs: 1 };
  it("itemKey와 fold는 선택이고 있으면 왕복한다", () => {
    expect(roundTrip(ConfirmCardSchema, base)).toEqual(base);
    const folded: ConfirmCard = { ...base, itemKey: "l1", fold: { status: "지난 초안" } };
    expect(roundTrip(ConfirmCardSchema, folded)).toEqual(folded);
  });
});
