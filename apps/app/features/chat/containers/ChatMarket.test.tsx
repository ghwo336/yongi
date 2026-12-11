import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import type { ConfirmCard, LiveCardView, StoredChatEvent } from "@yongi/shared";
import { color } from "@yongi/ui";
import { renderChatHarness, item } from "../../../testing/chat";
import { mockRouter, resetRouter } from "../../../testing/router";
import { useOnlineStore } from "../../net/use-online";
import { useSignStore } from "../../sign/sign-store";
import { ChatThreadContainer } from "./ChatThreadContainer";

jest.mock("expo-router", () => jest.requireActual("../../../testing/router").routerMock);

beforeEach(() => {
  resetRouter();
  useSignStore.setState({ current: undefined });
  useOnlineStore.setState({ online: true });
});

const card = (patch: Partial<ConfirmCard>): ConfirmCard => ({ errandId: "e1", action: "peer", variant: "result", say: "안내", lines: [], notes: [], ...patch });
const confirmEvent = (c: ConfirmCard): StoredChatEvent => ({ type: "confirm_card", card: c });
const base = (event: StoredChatEvent) => [item("e00", { type: "user", text: "시킴" }), item("e01", event)];
const photo = (id: string) => ({ id, url: "https://img.test/" + id + ".jpg", w: 100, h: 100 });
const deal = (patch: Record<string, unknown> = {}) => ({
  id: "d1",
  role: "seller",
  status: "funded",
  listing: { id: "l1", errandId: "e1", title: "에어팟 프로 2세대", body: "b", photos: [photo("p1")], priceShown: "95000000000000000000000", area: "합정", slots: [], status: "sold" },
  peerRef: "pr1",
  errandId: "eb1",
  peer: { yongiName: "별용이", species: "star", reputation: { deals: 3, stars: 4.7, noShows: 0, verified: true } },
  lines: [],
  ...patch,
});

describe("매물 초안과 구하기 (SellDraft, WantDraft)", () => {
  const sell = card({
    say: "사진 고마워용. 글은 제가 썼어용. 이대로 올릴까용?",
    lines: [{ label: "보여 줄 가격", value: "95,000원", tone: "strong" }, { label: "최저가", value: "80,000원" }, { label: "만나는 곳", value: "합정역 근처" }],
    notes: [{ icon: "lock", text: "최저가는 나만 봐요. 상대 용이에게는 안 보여요", chain: false }],
    primary: { label: "올려 줘", action: { do: "confirm" } },
    secondary: { label: "고칠래", action: { do: "focus" } },
    market: { photos: [photo("p1"), photo("p2")], canAddPhoto: true, title: "에어팟 프로 2세대", body: "작년 3월에 산 정품이에요." },
    consentToken: "tk",
    expiresAtMs: 1,
  });

  it("사진 줄, 제목과 설명, 줄(최저가는 서버가 본인 카드에 준 것), 자물쇠 문장, 두 버튼", async () => {
    await renderChatHarness(<ChatThreadContainer />, { history: base(confirmEvent(sell)) });
    await waitFor(() => expect(screen.getByText("에어팟 프로 2세대")).toBeTruthy());
    for (const text of ["작년 3월에 산 정품이에요.", "보여 줄 가격", "최저가", "80,000원", "최저가는 나만 봐요. 상대 용이에게는 안 보여요"]) expect(screen.getByText(text)).toBeTruthy();
    expect(screen.getByRole("button", { name: "사진 1" })).toBeTruthy(); // 크게 보기
    expect(screen.getByRole("button", { name: "사진 넣기" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "올려 줘" })).toBeTruthy();
  });

  it("올려 줘는 확인 토큰 그대로 (돈 없음, 응답 done이면 씀), 진동 impact light", async () => {
    const { app } = await renderChatHarness(<ChatThreadContainer />, { history: base(confirmEvent(sell)), handlers: { "POST /api/errands/e1/confirm": { body: { next: "done" } } } });
    await waitFor(() => expect(screen.getByRole("button", { name: "올려 줘" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "올려 줘" }));
    await waitFor(() => expect(app.mockApi.count("POST /api/errands/e1/confirm")).toBe(1));
    expect(app.mockApi.requests.find((r) => r.key === "POST /api/errands/e1/confirm")?.body).toEqual({ consentToken: "tk" });
    await waitFor(() => expect(screen.queryByRole("button", { name: "올려 줘" })).toBeNull());
    // 씀 모양 (sell-draft.md "올림"): 버튼은 없어지고 누른 글자 "올려 줘"가 결과 줄로 남는다. 고칠래도 함께 막힌다
    expect(screen.getByText("올려 줘")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "고칠래" })).toBeNull();
  });

  it("사진 더하기: 고른 사진(JPEG)을 올리는 동안 그 칸은 올리는 중, 올려 줘는 busy. 올리기가 끝나면 풀린다", async () => {
    let release: () => void = () => undefined;
    const { app } = await renderChatHarness(<ChatThreadContainer />, {
      history: base(confirmEvent(sell)),
      handlers: { "POST /api/market/photos": () => new Promise((resolve) => (release = () => resolve({ body: photo("p3") }))) },
    });
    app.photos.pick.mockResolvedValue([{ uri: "file:///a.jpg", name: "a.jpg", type: "image/jpeg" }]);
    await waitFor(() => expect(screen.getByRole("button", { name: "사진 넣기" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "사진 넣기" }));
    await waitFor(() => expect(app.mockApi.count("POST /api/market/photos")).toBe(1));
    expect(app.photos.pick).toHaveBeenCalledWith(8); // 10장까지, 이미 2장
    expect(screen.getByRole("image", { name: "사진 3" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "올려 줘" })).toBeDisabled();
    await act(async () => release());
    await waitFor(() => expect(screen.getByRole("button", { name: "사진 3" })).toBeTruthy());
    expect(screen.getByRole("button", { name: "올려 줘" })).not.toBeDisabled();
  });

  it("사진 올리기 실패는 그 칸만 실패 표시, 자동으로 다시 올리지 않는다", async () => {
    const { app } = await renderChatHarness(<ChatThreadContainer />, { history: base(confirmEvent(sell)), handlers: { "POST /api/market/photos": { status: 400, body: { error: { code: "MARKET_PHOTO_INVALID", message: "x" } } } } });
    app.photos.pick.mockResolvedValue([{ uri: "file:///a.jpg", name: "a.jpg", type: "image/jpeg" }]);
    await waitFor(() => expect(screen.getByRole("button", { name: "사진 넣기" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "사진 넣기" }));
    await waitFor(() => expect(screen.getAllByRole("button", { name: "사진 올리기 실패" })[0]).toBeTruthy());
    expect(app.mockApi.count("POST /api/market/photos")).toBe(1);
  });

  describe("사진 없는 초안 (DR-89, SellDraftNoPhoto, SellDraftFromChat)", () => {
    const noPhoto = card({ ...sell, say: "글은 제가 썼어용. 사진만 넣어 주면 바로 올릴 수 있어용.", market: { photos: [], canAddPhoto: true, title: "에어팟 프로 2세대", body: "정품이에요." } });
    const REASON = "사진을 1장 넣으면 올릴 수 있어요";

    it("사진 칸은 더하기 칸 하나와 안내 두 줄, 올려 줘는 꺼지고 이유 줄이 있다. 눌러도 서버를 부르지 않는다", async () => {
      const { app } = await renderChatHarness(<ChatThreadContainer />, { history: base(confirmEvent(noPhoto)) });
      await waitFor(() => expect(screen.getByText("사진을 넣어 주세요")).toBeTruthy());
      expect(screen.getByText("10장까지, 첫 사진이 대표")).toBeTruthy();
      expect(screen.getByRole("button", { name: "사진 넣기, 사진이 없어요" })).toBeTruthy();
      expect(screen.getByText(REASON)).toBeTruthy();
      const primary = screen.getByRole("button", { name: "올려 줘, " + REASON });
      expect(primary).toBeDisabled();
      await fireEvent.press(primary);
      expect(app.mockApi.count("POST /api/errands/e1/confirm")).toBe(0);
      expect(screen.getByRole("button", { name: "고칠래" })).not.toBeDisabled();
    });

    it("첫 사진이 올라가는 동안은 올리는 중 이유, 끝나면 켜지고 이유가 사라진다. 올려 줘는 올라간 사진 id를 싣는다 (같은 토큰)", async () => {
      let release: () => void = () => undefined;
      const { app } = await renderChatHarness(<ChatThreadContainer />, {
        history: base(confirmEvent(noPhoto)),
        handlers: {
          "POST /api/market/photos": () => new Promise((resolve) => (release = () => resolve({ body: photo("p9") }))),
          "POST /api/errands/e1/confirm": { body: { next: "done" } },
        },
      });
      app.photos.pick.mockResolvedValue([{ uri: "file:///a.jpg", name: "a.jpg", type: "image/jpeg" }]);
      await waitFor(() => expect(screen.getByRole("button", { name: "사진 넣기, 사진이 없어요" })).toBeTruthy());
      await fireEvent.press(screen.getByRole("button", { name: "사진 넣기, 사진이 없어요" }));
      await waitFor(() => expect(screen.getByText("사진을 올리는 중이에요")).toBeTruthy());
      expect(app.photos.pick).toHaveBeenCalledWith(10);
      expect(screen.queryByText("사진을 넣어 주세요")).toBeNull(); // 사진 칸이 생겨 안내 줄은 사라진다
      expect(screen.getByRole("button", { name: /^올려 줘/ })).toBeDisabled();
      await act(async () => release());
      await waitFor(() => expect(screen.getByRole("button", { name: "올려 줘" })).not.toBeDisabled());
      expect(screen.queryByText(REASON)).toBeNull();
      await fireEvent.press(screen.getByRole("button", { name: "올려 줘" }));
      await waitFor(() => expect(app.mockApi.count("POST /api/errands/e1/confirm")).toBe(1));
      expect(app.mockApi.requests.find((r) => r.key === "POST /api/errands/e1/confirm")?.body).toEqual({ consentToken: "tk", photoIds: ["p9"] });
    });

    it("실패만 있으면 실패 이유 줄을 보이고 올려 줘는 꺼진 채, 실패 칸을 누르면 다시 올린다 (자동 재시도 없음)", async () => {
      const { app } = await renderChatHarness(<ChatThreadContainer />, { history: base(confirmEvent(noPhoto)), handlers: { "POST /api/market/photos": { status: 400, body: { error: { code: "MARKET_PHOTO_INVALID", message: "x" } } } } });
      app.photos.pick.mockResolvedValue([{ uri: "file:///a.jpg", name: "a.jpg", type: "image/jpeg" }]);
      await waitFor(() => expect(screen.getByRole("button", { name: "사진 넣기, 사진이 없어요" })).toBeTruthy());
      await fireEvent.press(screen.getByRole("button", { name: "사진 넣기, 사진이 없어요" }));
      await waitFor(() => expect(screen.getByText("사진을 올리지 못했어요. 칸을 눌러 다시 올려 주세요")).toBeTruthy());
      expect(screen.getByRole("button", { name: /^올려 줘/ })).toBeDisabled();
      expect(app.mockApi.count("POST /api/market/photos")).toBe(1);
      await fireEvent.press(screen.getAllByRole("button", { name: "사진 올리기 실패" })[0]!);
      await waitFor(() => expect(app.mockApi.count("POST /api/market/photos")).toBe(2));
    });

    it("대화에서 가져온 사진: 사진 줄 아래 한 줄 \"대화에서 보낸 사진 2장을 넣었어요\", 올려 줘는 켜져 있다 (사진 0장 안내 없음)", async () => {
      const fromChat = card({ ...sell, say: "보내 준 사진으로 글을 썼어용. 이대로 올릴까용?", market: { photos: [photo("p1"), photo("p2")], canAddPhoto: true, fromChatPhotos: 2, title: "에어팟 프로 2세대", body: "정품이에요." } });
      await renderChatHarness(<ChatThreadContainer />, { history: base(confirmEvent(fromChat)) });
      await waitFor(() => expect(screen.getByText("대화에서 보낸 사진 2장을 넣었어요")).toBeTruthy());
      expect(screen.getByRole("button", { name: "올려 줘" })).not.toBeDisabled();
      expect(screen.queryByText("사진을 넣어 주세요")).toBeNull();
      expect(screen.queryByText(REASON)).toBeNull();
    });

    it("서버가 사진 0장 거절(MARKET_PHOTO_REQUIRED)을 주면 카드는 그대로 남는다 (자동 재시도 없음)", async () => {
      const withPhoto = card({ ...sell });
      const { app } = await renderChatHarness(<ChatThreadContainer />, { history: base(confirmEvent(withPhoto)), handlers: { "POST /api/errands/e1/confirm": { status: 409, body: { error: { code: "MARKET_PHOTO_REQUIRED", message: "x" } } } } });
      await waitFor(() => expect(screen.getByRole("button", { name: "올려 줘" })).toBeTruthy());
      await fireEvent.press(screen.getByRole("button", { name: "올려 줘" }));
      await waitFor(() => expect(app.mockApi.count("POST /api/errands/e1/confirm")).toBe(1));
      await waitFor(() => expect(screen.getByRole("button", { name: "올려 줘" })).not.toBeDisabled());
      expect(app.mockApi.count("POST /api/errands/e1/confirm")).toBe(1);
    });
  });

  const want = card({
    say: "이렇게 찾아볼게용. 걸어 둘까용?",
    lines: [{ label: "찾는 것", value: "에어팟 프로 2세대", tone: "strong" }, { label: "최고가", value: "90,000원", divider: true }, { label: "만나는 곳", value: "합정, 망원" }],
    notes: [{ icon: "lock", text: "최고가는 나만 봐요. 상대 용이에게는 안 보여요", chain: false }, { icon: "info", text: "맞는 물건이 나오면 제가 먼저 물어보고 알려 드려용", chain: false }],
    primary: { label: "걸어 둬", action: { do: "confirm" } },
    secondary: { label: "고칠래", action: { do: "focus" } },
    market: { conditions: ["정품", "케이스 포함", "배터리 문제 없음"] },
    consentToken: "tw",
    expiresAtMs: 1,
  });

  it("구하기: 조건 알약 셋(누름 없음), 자물쇠 문장, 안내 문장", async () => {
    await renderChatHarness(<ChatThreadContainer />, { history: base(confirmEvent(want)) });
    await waitFor(() => expect(screen.getByText("에어팟 프로 2세대")).toBeTruthy());
    expect(screen.getAllByTestId("tag-chip")).toHaveLength(3);
    for (const text of ["정품", "케이스 포함", "배터리 문제 없음", "최고가는 나만 봐요. 상대 용이에게는 안 보여요", "맞는 물건이 나오면 제가 먼저 물어보고 알려 드려용"]) expect(screen.getByText(text)).toBeTruthy();
  });

  it("조건이 없으면 알약 줄이 없다", async () => {
    await renderChatHarness(<ChatThreadContainer />, { history: base(confirmEvent({ ...want, market: { conditions: [] } })) });
    await waitFor(() => expect(screen.getByText("에어팟 프로 2세대")).toBeTruthy());
    expect(screen.queryByTestId("tag-chip")).toBeNull();
  });
});

describe("성사 확인과 거래 진행 (DealSeller, DealBuyer, DealHandoff, DealHold, DealDone)", () => {
  it("판매자 성사: 사진 한 장 상품 줄, 본인 인증됨, 방패 문장. 이대로 팔래는 확인(돈 없음)", async () => {
    const seller = card({
      say: "살 사람 찾았어용! 이대로 팔까용?",
      offer: { title: "에어팟 프로 2세대", sub: "별용이와 이야기 끝", icon: "tag" },
      lines: [{ label: "파는 가격", value: "85,000원", tone: "strong" }, { label: "사는 사람", value: "별용이, 거래 3번, 별점 4.7" }],
      notes: [{ icon: "shield", text: "돈은 건네고 3일이 지나면 들어와요", chain: true }],
      primary: { label: "이대로 팔래", action: { do: "confirm" } },
      secondary: { label: "안 팔래", action: { do: "decline" } },
      market: { thumb: photo("t1"), peerVerified: true },
      consentToken: "ts",
      expiresAtMs: 1,
    });
    const { app } = await renderChatHarness(<ChatThreadContainer />, { history: base(confirmEvent(seller)), handlers: { "POST /api/errands/e1/confirm": { body: { next: "done" } } } });
    await waitFor(() => expect(screen.getByTestId("offer-row-photo")).toBeTruthy());
    expect(screen.getByText("본인 인증됨")).toBeTruthy();
    expect(screen.getByText("돈은 건네고 3일이 지나면 들어와요")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "이대로 팔래" }));
    await waitFor(() => expect(app.mockApi.count("POST /api/errands/e1/confirm")).toBe(1));
    expect(mockRouter.push).not.toHaveBeenCalled();
  });

  it("구매자 성사(결제): 이걸로 살래는 다른 결제와 같은 길 (확인 뒤 서명 화면)", async () => {
    const buyer = card({
      action: "pay",
      variant: "pay",
      say: "이걸로 살까용?",
      lines: [{ label: "사는 가격", value: "85,000원", tone: "strong" }],
      primary: { label: "이걸로 살래", action: { do: "confirm" } },
      secondary: { label: "안 살래", action: { do: "decline" } },
      market: { photos: [photo("p1")], title: "에어팟 프로 2세대", peerVerified: true },
      consentToken: "tb",
      expiresAtMs: 1,
    });
    await renderChatHarness(<ChatThreadContainer />, {
      history: base(confirmEvent(buyer)),
      handlers: { "POST /api/errands/e1/confirm": { body: { next: "sign", step: { sign: { mode: "request", requestId: "r1", title: "t", expiresAtMs: Date.now() + 600000 }, summary: [{ label: "받는 곳", value: "중고" }] } } } },
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "이걸로 살래" })).toBeTruthy());
    expect(screen.queryByRole("button", { name: "사진 넣기" })).toBeNull(); // 구매자 카드는 사진을 더하지 못한다
    await fireEvent.press(screen.getByRole("button", { name: "이걸로 살래" }));
    await waitFor(() => expect(mockRouter.push).toHaveBeenCalledWith("/sign"));
  });

  it("DealHold: 남은 날, 줄, 방패 문장, 문제 있어요는 이의 시트로 (보조 버튼 하나)", async () => {
    const now = Date.now();
    const hold = card({
      action: "none",
      say: "받았어용! 3일 동안은 문제 있으면 말해 주세요.",
      lines: [{ label: "받은 때", value: "12월 4일 저녁 7시 12분" }],
      notes: [{ icon: "shield", text: "그동안 돈은 마루 체인에 묶여 있어요", chain: true }],
      secondary: { label: "문제 있어요", action: { do: "open", to: "market/dispute/[id]", id: "d1" } },
      market: { hold: { startedAtMs: now - 86_400_000, endsAtMs: now + 2 * 86_400_000 - 60_000 } },
    });
    await renderChatHarness(<ChatThreadContainer />, { history: base(confirmEvent(hold)) });
    await waitFor(() => expect(screen.getByText("2일 남았어요")).toBeTruthy());
    expect(screen.getByText("판매자에게 가기까지")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "문제 있어요" }));
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/market/dispute/[id]", params: { id: "d1" } });
  });

  it("DealHold: 하루 안이면 시간으로", async () => {
    const now = Date.now();
    const hold = card({ action: "none", say: "받았어용!", market: { hold: { startedAtMs: now - 2 * 86_400_000, endsAtMs: now + 5 * 3_600_000 } } });
    await renderChatHarness(<ChatThreadContainer />, { history: base(confirmEvent(hold)) });
    await waitFor(() => expect(screen.getByText("5시간 남았어요")).toBeTruthy());
  });

  const dealLive = (patch: Partial<LiveCardView>): StoredChatEvent => ({ type: "live_card", live: { errandId: "e1", state: "waiting", icon: "tag", title: "오늘 저녁 7시, 합정역 3번 출구", sub: "에어팟 프로 2세대, 85,000원", market: { dealId: "d1", statusLabel: "진행 중" }, ...patch } });

  it("DealHandoff(구매자): 확인 줄과 받았어, 못 받았어. 받았어는 POST received (같은 키)", async () => {
    const seen: string[] = [];
    const { app } = await renderChatHarness(<ChatThreadContainer />, {
      history: base(
        dealLive({
          checks: [{ state: "pass", text: "돈 묶어 둠 (마루 체인)" }, { state: "pass", text: "판매자가 건넸어요" }, { state: "todo", text: "받으면 알려 주세요" }],
          actions: [{ label: "받았어", action: { do: "market", op: "received", dealId: "d1" } }, { label: "못 받았어", action: { do: "market", op: "not_received", dealId: "d1" } }],
        }),
      ),
      handlers: {
        "GET /api/market/deals/d1": { body: deal() },
        "POST /api/market/deals/d1/received": ({ headers }) => (seen.push(headers["Idempotency-Key"] ?? ""), { body: deal({ status: "received" }) }),
        "POST /api/market/deals/d1/not-received": { body: deal() },
      },
    });
    await waitFor(() => expect(screen.getByText("판매자가 건넸어요")).toBeTruthy());
    expect(screen.getByText("진행 중")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "받았어" }));
    await waitFor(() => expect(app.mockApi.count("POST /api/market/deals/d1/received")).toBe(1));
    expect(seen[0]).not.toBe("");
    expect(app.haptics.impactLight).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole("button", { name: "못 받았어" }));
    await waitFor(() => expect(app.mockApi.count("POST /api/market/deals/d1/not-received")).toBe(1));
  });

  it("판매자 거래 날 카드: 건넸어는 주 알약, 못 만났어는 글자 버튼이고 누르면 서버를 부르지 않고 못 만났어 시트를 연다 (Y-40, DR-107)", async () => {
    const { app } = await renderChatHarness(<ChatThreadContainer />, {
      history: base(
        dealLive({
          big: true,
          checks: [{ state: "pass", text: "돈 맡겨 둠 (마루 체인)" }, { state: "wait", text: "만나서 건네면 눌러 주세요" }],
          actions: [{ label: "건넸어", action: { do: "market", op: "handed", dealId: "d1" } }, { label: "못 만났어", action: { do: "open", to: "market/not-met/[id]", id: "d1" } }],
        }),
      ),
      handlers: { "GET /api/market/deals/d1": { body: deal() } },
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "못 만났어" })).toBeTruthy());
    // 글자 버튼: 15 muted, 알약 바탕이 없다 (DevAnswers1209f, 2026-12-11b DECISIONS 5절)
    expect(screen.getByText("못 만났어")).toHaveStyle({ fontSize: 15, color: color.muted });
    await fireEvent.press(screen.getByRole("button", { name: "못 만났어" }));
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/market/not-met/[id]", params: { id: "d1" } });
    expect(app.mockApi.count("POST /api/market/deals/d1/not-met")).toBe(0);
    expect(app.mockApi.count("POST /api/market/deals/d1/handed")).toBe(0);
  });

  const buyerDay = (handed: boolean): StoredChatEvent =>
    dealLive({
      big: true,
      market: { dealId: "d1", statusLabel: "진행 중", ...(handed ? {} : { peerName: "별용이" }) },
      checks: handed ? [{ state: "pass", text: "돈 맡겨 둠 (마루 체인)" }, { state: "pass", text: "판매자가 건넸어요" }, { state: "wait", text: "받으면 알려 주세요" }] : [{ state: "pass", text: "돈 맡겨 둠 (마루 체인)" }, { state: "wait", text: "받으면 알려 주세요" }],
      actions: [{ label: "받았어", action: { do: "market", op: "received", dealId: "d1" } }, { label: "못 받았어", action: { do: "market", op: "not_received", dealId: "d1" } }],
    });

  it("건네기 전에 받았어(MARKET_DEAL_NOT_HANDED): 카드는 그대로, 버튼 아래 info 한 줄 (빨강 아님), 판매자가 건넨 새 카드가 오면 줄이 사라진다 (DR-106)", async () => {
    const { app, push } = await renderChatHarness(<ChatThreadContainer />, {
      history: base(buyerDay(false)),
      handlers: { "POST /api/market/deals/d1/received": { status: 409, body: { error: { code: "MARKET_DEAL_NOT_HANDED", message: "x" } } } },
    });
    const line = '별용이가 아직 "건넸어"를 누르지 않았어요. 누르면 알려 드릴게요. 돈은 그대로 맡겨 둬요';
    await waitFor(() => expect(screen.getByRole("button", { name: "받았어" })).toBeTruthy());
    expect(screen.queryByText(line)).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "받았어" }));
    await waitFor(() => expect(screen.getByText(line)).toBeTruthy());
    expect(app.mockApi.count("POST /api/market/deals/d1/received")).toBe(1);
    // 카드는 그대로 (버튼 둘 살아 있고, 같은 글), 기한이 지났다는 글은 없다
    expect(screen.getByRole("button", { name: "받았어" })).not.toBeDisabled();
    expect(screen.getByRole("button", { name: "못 받았어" })).toBeTruthy();
    expect(screen.queryByText(/기한/)).toBeNull();
    expect(screen.getByText(line)).toHaveStyle({ fontSize: 12 });
    await push(buyerDay(true), "e02");
    await waitFor(() => expect(screen.getByText("판매자가 건넸어요")).toBeTruthy());
    expect(screen.queryByText(line)).toBeNull();
  });

  it("다른 거절(기한 지남 MARKET_DEAL_EXPIRED)에는 건네기 전 줄이 없다", async () => {
    await renderChatHarness(<ChatThreadContainer />, {
      history: base(buyerDay(false)),
      handlers: { "POST /api/market/deals/d1/received": { status: 409, body: { error: { code: "MARKET_DEAL_EXPIRED", message: "x" } } } },
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "받았어" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "받았어" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "받았어" })).not.toBeDisabled());
    expect(screen.queryByText(/건넸어"를 누르지/)).toBeNull();
  });

  it("DealHandoff(판매자): 건넸어 하나", async () => {
    const { app } = await renderChatHarness(<ChatThreadContainer />, {
      history: base(dealLive({ actions: [{ label: "건넸어", action: { do: "market", op: "handed", dealId: "d1" } }] })),
      handlers: { "GET /api/market/deals/d1": { body: deal() }, "POST /api/market/deals/d1/handed": { body: deal({ status: "handed" }) } },
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "건넸어" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "건넸어" }));
    await waitFor(() => expect(app.mockApi.count("POST /api/market/deals/d1/handed")).toBe(1));
  });

  it("끊김이면 거래 버튼은 비활성", async () => {
    useOnlineStore.setState({ online: false });
    await renderChatHarness(<ChatThreadContainer />, { history: base(dealLive({ actions: [{ label: "건넸어", action: { do: "market", op: "handed", dealId: "d1" } }] })), handlers: { "GET /api/market/deals/d1": { body: deal() } } });
    await waitFor(() => expect(screen.getByRole("button", { name: "건넸어" })).toBeDisabled());
  });

  const done = card({
    action: "none",
    say: "85,000원 들어왔어용!",
    lines: [{ label: "판 물건", value: "에어팟 프로 2세대" }, { label: "받은 돈", value: "85,000원", tone: "strong" }],
    notes: [{ icon: "info", text: "별점은 상대 용이의 평판에 남아요", chain: false }],
    market: { receiptUrl: "https://explorer.test/tx/0xabc", rateFor: "별용이와 거래는 어땠어요?", dealId: "d1" },
  });

  it("DealDone: 물음은 서버 글 그대로(조사 맞춘 것), 영수증 링크는 외부 브라우저, 별점 물음과 별 다섯, 안내는 판 밖", async () => {
    const { app } = await renderChatHarness(<ChatThreadContainer />, { history: base(confirmEvent(done)), handlers: {} });
    await waitFor(() => expect(screen.getByText("별용이와 거래는 어땠어요?")).toBeTruthy());
    expect(screen.getByText("별점은 상대 용이의 평판에 남아요")).toBeTruthy();
    expect(screen.getAllByRole("radio")).toHaveLength(5);
    await fireEvent.press(screen.getByRole("button", { name: "마루 체인 영수증" }));
    expect(app.links.openExternal).toHaveBeenCalledWith("https://explorer.test/tx/0xabc");
  });

  it("별 하나를 누르면 그 별까지 바로 보낸다 (POST rate { stars })", async () => {
    const { app } = await renderChatHarness(<ChatThreadContainer />, {
      history: base(confirmEvent(done)),
      handlers: { "POST /api/market/deals/d1/rate": { status: 204 } },
    });
    await waitFor(() => expect(screen.getByRole("radio", { name: "별 4개" })).not.toBeDisabled());
    await fireEvent.press(screen.getByRole("radio", { name: "별 4개" }));
    await waitFor(() => expect(app.mockApi.count("POST /api/market/deals/d1/rate")).toBe(1));
    expect(app.mockApi.requests.find((r) => r.key === "POST /api/market/deals/d1/rate")?.body).toEqual({ stars: 4 });
  });

  it("별점 보내기 실패는 빈 별로 돌아간다 (다시 누를 수 있다)", async () => {
    const { app } = await renderChatHarness(<ChatThreadContainer />, {
      history: base(confirmEvent(done)),
      handlers: { "POST /api/market/deals/d1/rate": { status: 500, body: { error: { code: "INTERNAL", message: "x" } } } },
    });
    await waitFor(() => expect(screen.getByRole("radio", { name: "별 2개" })).not.toBeDisabled());
    await fireEvent.press(screen.getByRole("radio", { name: "별 2개" }));
    await waitFor(() => expect(app.mockApi.count("POST /api/market/deals/d1/rate")).toBe(1));
    await waitFor(() => expect(screen.getByRole("radio", { name: "별 2개" })).not.toBeChecked());
    expect(screen.queryByRole("alert")).toBeNull(); // DR-44: 토스트와 알림 없이 빈 별로 되돌리기만
    await waitFor(() => expect(screen.getByRole("radio", { name: "별 2개" })).not.toBeDisabled());
  });

  it("구매자 쪽도 market.dealId로 보낸다 (내 거래 목록을 읽지 않는다)", async () => {
    const buyerDone = { ...done, market: { ...done.market, dealId: "d7", rateFor: "꽃용이과 거래는 어땠어요?" } };
    const { app } = await renderChatHarness(<ChatThreadContainer />, { history: base(confirmEvent(buyerDone)), handlers: { "POST /api/market/deals/d7/rate": { status: 204 } } });
    await waitFor(() => expect(screen.getByText("꽃용이과 거래는 어땠어요?")).toBeTruthy());
    await fireEvent.press(screen.getByRole("radio", { name: "별 5개" }));
    await waitFor(() => expect(app.mockApi.count("POST /api/market/deals/d7/rate")).toBe(1));
    expect(app.mockApi.count("GET /api/market/mine")).toBe(0);
  });

  it("환불로 끝난 카드(rateFor 없음)는 별점 물음이 없다", async () => {
    await renderChatHarness(<ChatThreadContainer />, { history: base(confirmEvent({ ...done, market: { receiptUrl: "https://explorer.test/tx/0xabc" } })) });
    await waitFor(() => expect(screen.getByText("85,000원 들어왔어용!")).toBeTruthy());
    expect(screen.queryByTestId("star-rating")).toBeNull();
  });
});

describe("사진 줄 자리 (media)", () => {
  it("사진 줄은 흰 판 안이 아니라 용이 말과 판 사이(media)에 있다", async () => {
    const sell = card({ say: "이대로 올릴까용?", lines: [{ label: "보여 줄 가격", value: "95,000원" }], primary: { label: "올려 줘", action: { do: "confirm" } }, market: { photos: [photo("p1")], canAddPhoto: true, title: "에어팟" }, consentToken: "t", expiresAtMs: 1 });
    await renderChatHarness(<ChatThreadContainer />, { history: base(confirmEvent(sell)) });
    await waitFor(() => expect(screen.getByTestId("photo-strip")).toBeTruthy());
    expect(screen.getByTestId("panel")).toBeTruthy();
    // 사진 줄은 판의 자손이 아니다
    let node = screen.getByTestId("photo-strip").parent;
    let insidePanel = false;
    while (node) {
      if (node.props?.testID === "panel") insidePanel = true;
      node = node.parent;
    }
    expect(insidePanel).toBe(false);
  });
});

describe("구독 그만두기 (subscriptionId)", () => {
  it("cancel 동작에 subscriptionId가 있으면 구독 경로로 (심부름 취소 경로는 부르지 않는다)", async () => {
    const cancelCard = card({
      action: "cancel",
      variant: "pay",
      say: "커피 구독을 그만둘까용?",
      lines: [{ label: "다음 회차", value: "12월 7일" }],
      primary: { label: "그만둘래", action: { do: "cancel", subscriptionId: "s1" } },
      secondary: { label: "그대로 둘래", action: { do: "decline" } },
      consentToken: "ct",
      expiresAtMs: 1,
    });
    const { app } = await renderChatHarness(<ChatThreadContainer />, { history: base(confirmEvent(cancelCard)), handlers: { "POST /api/subscriptions/s1/cancel": { body: { id: "s1", serviceId: "subscription-mock", title: "커피 구독", status: "cancelled" } } } });
    await waitFor(() => expect(screen.getByRole("button", { name: "그만둘래" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "그만둘래" }));
    await waitFor(() => expect(app.mockApi.count("POST /api/subscriptions/s1/cancel")).toBe(1));
    expect(app.mockApi.requests.find((r) => r.key === "POST /api/subscriptions/s1/cancel")?.body).toEqual({ consentToken: "ct" });
    expect(app.mockApi.count("POST /api/errands/e1/cancel")).toBe(0);
    expect(app.haptics.impactLight).toHaveBeenCalledTimes(1);
  });
});

describe("중고 내리기 카드 (DR-112, MarketWithdrawStates 3번 타일)", () => {
  const takedown = (patch: Partial<ConfirmCard> = {}): ConfirmCard =>
    card({
      action: "none",
      say: "마우스 MX Master 3S를 내릴까용?",
      offer: { title: "마우스 MX Master 3S", sub: "올린 지 2일 · 95,000원", icon: "tag" },
      notes: [{ icon: "info", text: "물용이와 흥정 중이에요. 내리면 흥정도 접혀요.", chain: false }],
      primary: { label: "내려 줘", action: { do: "market", op: "withdraw", listingId: "l1" } },
      secondary: { label: "그대로 둘래", action: { do: "dismiss" } },
      market: { thumb: photo("p1"), noteInside: true },
      itemKey: "l1",
      fold: { status: "내렸어요" },
      ...patch,
    });

  it("흰 판 안에 사진 줄과 흥정 중 줄, 내려 줘는 세션으로 내리기 API 한 번 (확인 토큰 없음)", async () => {
    const { app } = await renderChatHarness(<ChatThreadContainer />, { history: base(confirmEvent(takedown())), handlers: { "POST /api/market/listings/l1/withdraw": { status: 204 } } });
    await waitFor(() => expect(screen.getByText("마우스 MX Master 3S를 내릴까용?")).toBeTruthy());
    expect(screen.getByText("올린 지 2일 · 95,000원")).toBeTruthy();
    expect(screen.getByText("물용이와 흥정 중이에요. 내리면 흥정도 접혀요.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "내려 줘" }));
    await waitFor(() => expect(app.mockApi.count("POST /api/market/listings/l1/withdraw")).toBe(1));
  });

  it("그대로 둘래는 서버를 부르지 않는다", async () => {
    const { app } = await renderChatHarness(<ChatThreadContainer />, { history: base(confirmEvent(takedown())), handlers: {} });
    await waitFor(() => expect(screen.getByRole("button", { name: "그대로 둘래" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "그대로 둘래" }));
    expect(app.mockApi.count("POST /api/market/listings/l1/withdraw")).toBe(0);
  });
});

describe("용이끼리 이야기 (PeerTalk)", () => {
  const lines = Array.from({ length: 8 }, (_, i) => ({ from: (i % 2 === 0 ? "theirs" : "mine") as "theirs" | "mine", text: "말 " + String(i + 1), at: i }));
  const talk = (extra: Record<string, unknown> = {}): StoredChatEvent => ({
    type: "live_card",
    live: { errandId: "e1", state: "waiting", icon: "tag", title: "별용이와 이야기 중", sub: "에어팟 프로 2세대", market: { dealId: "d1", statusLabel: "진행 중", peerName: "별용이", lines, ...extra } },
  });

  it("짧은 카드: 마지막 말 한 줄과 이야기 보기. 앞의 말 접기와 가격 안내 줄은 없다", async () => {
    await renderChatHarness(<ChatThreadContainer />, { history: base(talk({ threadId: "t1" })), handlers: { "GET /api/market/deals/d1": { body: deal() } } });
    await waitFor(() => expect(screen.getByText("별용이와 이야기 중")).toBeTruthy());
    expect(screen.getByText("진행 중")).toBeTruthy();
    expect(screen.getAllByTestId("peer-message")).toHaveLength(1);
    expect(screen.getByLabelText("꽃용이: 말 8")).toBeTruthy();
    expect(screen.queryByText("말 1")).toBeNull();
    expect(screen.queryByText(/앞의 말/)).toBeNull();
    expect(screen.queryByText("가격은 서로 정한 범위 안에서만 맞춰요")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "이야기 보기" }));
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/peer/[threadId]", params: { threadId: "t1" } });
  });

  it.each([
    ["agreed", "가격이 맞아 거래 카드로 넘어갔어요", true],
    ["mismatch", "가격이 안 맞아 이야기를 마쳤어요", false],
    ["closed", "이야기가 끝났어요", false],
  ] as const)("끝남 접힌 모양(%s, DR-95): 끝남, 한 줄 이유, 이야기 보기만. 점과 마지막 말 없음, 체크는 합의만", async (reason, text, good) => {
    const ended: StoredChatEvent = {
      type: "live_card",
      live: { errandId: "e1", state: "done", icon: "tag", title: "별용이와 이야기 끝", sub: "에어팟 프로 2세대", doneText: "끝남", market: { dealId: "d1", threadId: "t1", statusLabel: "끝남", peerName: "별용이", peerSpecies: "star", ended: { reason, text } } },
    };
    await renderChatHarness(<ChatThreadContainer />, { history: base(ended) });
    await waitFor(() => expect(screen.getByText("별용이와 이야기 끝")).toBeTruthy());
    expect(screen.getByTestId("live-card-ended-label")).toHaveTextContent("끝남");
    expect(screen.getByText(text)).toBeTruthy();
    expect(screen.queryByTestId("peer-message")).toBeNull();
    expect(screen.queryByTestId("pulse-dots")).toBeNull();
    expect(screen.queryByTestId("icon-check", { hidden: true }) !== null).toBe(good);
    expect(screen.getByRole("button", { name: /별용이와 이야기 끝/ }).props.accessibilityLabel).toContain(text);
    await fireEvent.press(screen.getByRole("button", { name: "이야기 보기" }));
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/peer/[threadId]", params: { threadId: "t1" } });
  });

  it("카드에 상대 종(peerSpecies)이 실려 오면 거래를 따로 읽지 않는다", async () => {
    const { app } = await renderChatHarness(<ChatThreadContainer />, { history: base(talk({ threadId: "t1", peerSpecies: "star" })), handlers: { "GET /api/market/deals/d1": { body: deal() } } });
    await waitFor(() => expect(screen.getAllByTestId("peer-message")).toHaveLength(1));
    expect(app.mockApi.count("GET /api/market/deals/d1")).toBe(0);
  });

  it("이야기 번호가 없으면 이야기 보기 줄이 없다", async () => {
    await renderChatHarness(<ChatThreadContainer />, { history: base(talk()), handlers: { "GET /api/market/deals/d1": { body: deal() } } });
    await waitFor(() => expect(screen.getByText("별용이와 이야기 중")).toBeTruthy());
    expect(screen.queryByRole("button", { name: "이야기 보기" })).toBeNull();
  });

  it("짧은 카드에는 system 줄을 올리지 않는다 (사람 말이 없으면 말 줄 없이 머리만)", async () => {
    await renderChatHarness(<ChatThreadContainer />, { history: base(talk({ lines: [{ from: "system", text: "짝이 생겼어요", at: 1 }] })), handlers: { "GET /api/market/deals/d1": { body: deal() } } });
    await waitFor(() => expect(screen.getByText("별용이와 이야기 중")).toBeTruthy());
    expect(screen.queryByText("짝이 생겼어요")).toBeNull();
    expect(screen.queryByTestId("peer-message")).toBeNull();
  });
});
