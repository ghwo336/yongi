import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import type { ConfirmCard, LiveCardView, StoredChatEvent } from "@yongi/shared";
import { AccessibilityInfo } from "react-native";
import { renderChatHarness, item } from "../../../testing/chat";
import { mockRouter, resetRouter } from "../../../testing/router";
import { useOnlineStore } from "../../net/use-online";
import { useSignStore } from "../../sign/sign-store";
import { ChatThreadContainer } from "./ChatThreadContainer";

jest.mock("expo-router", () => jest.requireActual("../../../testing/router").routerMock);

let announce: jest.SpyInstance;
let announceQueued: jest.SpyInstance;
beforeEach(() => {
  resetRouter();
  useSignStore.setState({ current: undefined });
  useOnlineStore.setState({ online: true });
  announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => undefined);
  announceQueued = jest.spyOn(AccessibilityInfo, "announceForAccessibilityWithOptions").mockImplementation(() => undefined);
});
afterEach(() => {
  announce.mockRestore();
  announceQueued.mockRestore();
});

const draft: ConfirmCard = {
  errandId: "e1",
  action: "peer",
  variant: "pay",
  say: "이대로 올릴까용?",
  lines: [{ label: "보여 줄 가격", value: "95,000원", tone: "strong" }],
  notes: [],
  primary: { label: "올려 줘", action: { do: "confirm" } },
  secondary: { label: "고칠래", action: { do: "focus" } },
  market: { title: "에어팟 프로 2세대", photos: [{ id: "p1", url: "https://img.test/p1.jpg", w: 100, h: 100 }], canAddPhoto: true },
  itemKey: "l1",
  fold: { status: "지난 초안" },
  consentToken: "tk",
  expiresAtMs: 1,
};
const fold = (patch: Partial<LiveCardView>): StoredChatEvent => ({ type: "live_card", live: { errandId: "e1", state: "done", icon: "tag", title: "에어팟 프로 2세대", itemKey: "l1", ...patch } });
const listed = fold({ fold: { status: "올렸어요 · 95,000원" } });
const talk = (text: string) => fold({ state: "waiting", title: "별용이와 이야기 중", sub: "에어팟 프로 2세대", fold: { status: "별용이와 이야기 중" }, market: { dealId: "d1", threadId: "t1", statusLabel: "진행 중", peerName: "별용이", lines: [{ from: "theirs", text, at: 1 }] } });

describe("대화 속 중고 카드 접기 (ChatMarketFold, DR-98)", () => {
  it("살아 있는 초안은 크게(버튼 그대로), 접힌 줄은 아직 없다", async () => {
    await renderChatHarness(<ChatThreadContainer />, { history: [item("e01", { type: "confirm_card", card: draft })] });
    await waitFor(() => expect(screen.getByRole("button", { name: /올려 줘/ })).toBeTruthy());
    expect(screen.queryByTestId("card-fold")).toBeNull();
  });

  it("기록: 초안 다음에 올렸어요 줄이 있으면 줄 하나만, 라벨은 제목 상태 (쉼표), 초안은 없다", async () => {
    await renderChatHarness(<ChatThreadContainer />, { history: [item("e01", { type: "confirm_card", card: draft }), item("e02", listed)] });
    await waitFor(() => expect(screen.getByRole("button", { name: "에어팟 프로 2세대, 올렸어요, 95,000원" })).toBeTruthy());
    expect(screen.getAllByTestId("card-fold")).toHaveLength(1);
    expect(screen.queryByRole("button", { name: /올려 줘/ })).toBeNull();
    expect(AccessibilityInfo.announceForAccessibilityWithOptions).not.toHaveBeenCalled(); // 기록을 여는 것은 읽지 않는다
  });

  it("줄을 누르면 내 중고 거래 상세 (심부름)", async () => {
    await renderChatHarness(<ChatThreadContainer />, { history: [item("e01", listed), item("e02", fold({ errandId: "e2", itemKey: "w1", state: "waiting", fold: { status: "별용이와 이야기 중" }, sub: "자전거", market: { dealId: "d2", threadId: "t9", statusLabel: "진행 중" } }))] });
    await waitFor(() => expect(screen.getAllByTestId("card-fold")).toHaveLength(2));
    await fireEvent.press(screen.getByRole("button", { name: "에어팟 프로 2세대, 올렸어요, 95,000원" }));
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/errands/[id]", params: { id: "e1" } });

  });

  it("스트림으로 새 소식이 오면 옛 줄은 빠지고 최신 줄 하나가 아래에 오며 상태 글을 한 번 읽어 준다", async () => {
    const view = await renderChatHarness(<ChatThreadContainer />, { history: [item("e01", { type: "confirm_card", card: draft })] });
    await waitFor(() => expect(screen.getByRole("button", { name: /올려 줘/ })).toBeTruthy());
    await view.push(listed, "e02");
    await waitFor(() => expect(screen.getByRole("button", { name: "에어팟 프로 2세대, 올렸어요, 95,000원" })).toBeTruthy());
    expect(screen.queryByRole("button", { name: /올려 줘/ })).toBeNull();
    expect(AccessibilityInfo.announceForAccessibilityWithOptions).toHaveBeenCalledTimes(1);
    expect(AccessibilityInfo.announceForAccessibilityWithOptions).toHaveBeenCalledWith("올렸어요 · 95,000원", { queue: true });
    await view.push(fold({ fold: { status: "팔기로 했어요 · 12월 11일(목) 오후 7:00" } }), "e03");
    await waitFor(() => expect(screen.getByRole("button", { name: "에어팟 프로 2세대, 팔기로 했어요, 12월 11일(목) 오후 7:00" })).toBeTruthy());
    expect(screen.getAllByTestId("card-fold")).toHaveLength(1);
    expect(AccessibilityInfo.announceForAccessibilityWithOptions).toHaveBeenCalledTimes(2);
  });

  it("이야기 중 줄은 말이 오가도 같은 줄이고 다시 읽지 않는다", async () => {
    const view = await renderChatHarness(<ChatThreadContainer />, { history: [item("e01", talk("하나"))] });
    await waitFor(() => expect(screen.getAllByTestId("card-fold")).toHaveLength(1));
    await view.push(talk("둘"), "e02");
    await view.push(talk("셋"), "e03");
    expect(screen.getAllByTestId("card-fold")).toHaveLength(1);
    expect(screen.getByTestId("card-fold-dot", { includeHiddenElements: true })).toBeTruthy();
    expect(AccessibilityInfo.announceForAccessibilityWithOptions).not.toHaveBeenCalled();
  });

  it("누른 초안은 결과 줄이 오기 전까지 크게 남고 (씀), 줄이 오면 빠진다", async () => {
    const view = await renderChatHarness(<ChatThreadContainer />, { history: [item("e01", { type: "confirm_card", card: draft })], handlers: { "POST /api/errands/e1/confirm": { body: { status: "running" } } } });
    await waitFor(() => expect(screen.getByRole("button", { name: /올려 줘/ })).toBeTruthy());
    await act(async () => {
      await fireEvent.press(screen.getByRole("button", { name: /올려 줘/ }));
    });
    expect(screen.queryByTestId("card-fold")).toBeNull();
    await view.push(listed, "e02");
    await waitFor(() => expect(screen.getAllByTestId("card-fold")).toHaveLength(1));
    expect(screen.queryByRole("button", { name: /올려 줘/ })).toBeNull();
  });

  it("이야기 줄을 누르면 용이끼리 이야기 화면", async () => {
    await renderChatHarness(<ChatThreadContainer />, { history: [item("e01", fold({ errandId: "e2", itemKey: "w1", state: "waiting", fold: { status: "별용이와 이야기 중" }, sub: "자전거", market: { dealId: "d2", threadId: "t9", statusLabel: "진행 중" } }))] });
    await waitFor(() => expect(screen.getAllByTestId("card-fold")).toHaveLength(1));
    await fireEvent.press(screen.getByRole("button", { name: "자전거, 별용이와 이야기 중" }));
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/peer/[threadId]", params: { threadId: "t9" } });
  });

  it("성사 확인 카드(크게) 뒤에 늦은 이야기 줄이 와도 카드가 남는다", async () => {
    const dealCard: ConfirmCard = { ...draft, say: "살 사람 찾았어용! 이대로 팔까용?", primary: { label: "이대로 팔래", action: { do: "confirm" } }, secondary: { label: "안 팔래", action: { do: "decline" } }, market: { canAddPhoto: false }, offer: { title: "에어팟 프로 2세대", icon: "tag" }, fold: { status: "지난 확인", deal: true } };
    await renderChatHarness(<ChatThreadContainer />, { history: [item("e01", { type: "confirm_card", card: dealCard }), item("e02", talk("늦은 말"))] });
    await waitFor(() => expect(screen.getByRole("button", { name: /이대로 팔래/ })).toBeTruthy());
    expect(screen.queryByTestId("card-fold")).toBeNull();
  });

  const doneCard: ConfirmCard = { errandId: "e1", action: "none", variant: "result", say: "거래가 끝났어용!", lines: [], notes: [], title: "에어팟 프로 2세대", itemKey: "l1", fold: { status: "샀어요 · 85,000원", tone: "good", deal: true }, market: { dealId: "d1", rateFor: "별용이와 거래는 어땠어요?" } };

  it("정산 끝 카드는 별점을 보내도 앱이 따로 접지 않는다 (서버가 줄을 보내면 접힌다, DR-103)", async () => {
    const view = await renderChatHarness(<ChatThreadContainer />, { history: [item("e01", { type: "confirm_card", card: doneCard })], handlers: { "POST /api/market/deals/d1/rate": { status: 204 } } });
    await waitFor(() => expect(screen.getByRole("radio", { name: "별 5개" })).not.toBeDisabled());
    expect(screen.queryByTestId("card-fold")).toBeNull();
    await act(async () => {
      await fireEvent.press(screen.getByRole("radio", { name: "별 5개" }));
    });
    expect(screen.queryByTestId("card-fold")).toBeNull();
    await view.push(fold({ fold: { status: "샀어요 · 85,000원", tone: "good", deal: true } }), "e02");
    await waitFor(() => expect(screen.getByRole("button", { name: "에어팟 프로 2세대, 샀어요, 85,000원" })).toBeTruthy());
    expect(screen.queryByRole("radio", { name: "별 5개" })).toBeNull();
  });

  it("이미 별점을 준 정산 끝 카드(myRating)는 크게 남지 않고 한 줄이다", async () => {
    const rated: ConfirmCard = { ...doneCard, market: { dealId: "d1", rateFor: "별용이와 거래는 어땠어요?", myRating: 4 } };
    await renderChatHarness(<ChatThreadContainer />, { history: [item("e01", { type: "confirm_card", card: rated })] });
    await waitFor(() => expect(screen.getByRole("button", { name: "에어팟 프로 2세대, 샀어요, 85,000원" })).toBeTruthy());
    expect(screen.queryByRole("radio", { name: "별 5개" })).toBeNull();
  });

  it("3일 안에 안 매기면 줄 끝에 별점 남기기, 줄에는 매물 사진 한 장이 같이 온다", async () => {
    await renderChatHarness(<ChatThreadContainer />, {
      history: [item("e01", { type: "confirm_card", card: doneCard }), item("e02", fold({ fold: { status: "샀어요 · 85,000원 · 별점 남기기", tone: "good", deal: true }, thumb: { id: "p1", url: "https://img.test/p1.jpg", w: 100, h: 100 } }))],
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "에어팟 프로 2세대, 샀어요, 85,000원, 별점 남기기" })).toBeTruthy());
    expect(screen.getByTestId("card-fold-photo", { includeHiddenElements: true })).toBeTruthy();
  });

  it("거래 날 큰 카드(big)는 줄로 접히지 않고, 같은 물건의 다음 줄이 오면 줄로 접힌다 (DR-103)", async () => {
    const day = fold({
      state: "waiting",
      title: "오늘 오후 7:00, 합정",
      sub: "에어팟 프로 2세대, 85,000원",
      big: true,
      foot: "건네고 3일이 지나면 돈이 들어와요",
      fold: { status: "돈 맡겼어요 · 12월 11일(목) 합정", deal: true },
      market: { dealId: "d1", statusLabel: "오늘" },
      checks: [{ state: "pass", text: "돈 맡겨 둠 (마루 체인)" }, { state: "wait", text: "만나서 건네면 눌러 주세요" }],
      actions: [{ label: "건넸어", action: { do: "market", op: "handed", dealId: "d1" } }],
    });
    const view = await renderChatHarness(<ChatThreadContainer />, { history: [item("e01", day)] });
    await waitFor(() => expect(screen.getByRole("button", { name: "건넸어" })).toBeTruthy());
    expect(screen.getByText("건네고 3일이 지나면 돈이 들어와요")).toBeTruthy();
    expect(screen.queryByTestId("card-fold")).toBeNull();
    await view.push(fold({ fold: { status: "건넸어요 · 3일 뒤 들어와요", deal: true } }), "e02");
    await waitFor(() => expect(screen.getByRole("button", { name: "에어팟 프로 2세대, 건넸어요, 3일 뒤 들어와요" })).toBeTruthy());
    expect(screen.queryByRole("button", { name: "건넸어" })).toBeNull();
  });

  it("눌릴 수 있는 사는 쪽 결제 카드는 뒤에 온 이야기 줄이 가리지 않는다 (결제 서명 취소, 막힘, DR-103)", async () => {
    const pay: ConfirmCard = { ...draft, say: "이걸로 살까용?", primary: { label: "이걸로 살래", action: { do: "confirm" } }, secondary: { label: "안 살래", action: { do: "decline" } }, itemKey: "w1", fold: { status: "지난 확인", deal: true }, market: { title: "에어팟 프로 2세대" } };
    await renderChatHarness(<ChatThreadContainer />, { history: [item("e01", { type: "confirm_card", card: pay }), item("e02", fold({ itemKey: "w1", fold: { status: "찾는 중" } }))] });
    await waitFor(() => expect(screen.getByRole("button", { name: /이걸로 살래/ })).toBeTruthy());
    expect(screen.queryByTestId("card-fold")).toBeNull();
  });
});
