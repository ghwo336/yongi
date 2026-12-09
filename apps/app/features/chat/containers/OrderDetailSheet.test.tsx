import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import type { ConfirmCard, OptionDetail, StoredChatEvent } from "@yongi/shared";
import { color } from "@yongi/ui";
import { renderChatHarness, item } from "../../../testing/chat";
import { mockRouter, resetRouter } from "../../../testing/router";
import { useOnlineStore } from "../../net/use-online";
import { ChatThreadContainer } from "./ChatThreadContainer";
import { OrderDetailSheetContainer } from "./OrderDetailSheetContainer";

jest.mock("expo-router", () => jest.requireActual("../../../testing/router").routerMock);

beforeEach(() => {
  resetRouter();
  useOnlineStore.setState({ online: true });
});

const WON = 10n ** 18n;
const payCard = (total: string, token: string, withEdit = true): ConfirmCard => ({
  errandId: "e1",
  action: "pay",
  variant: "pay",
  say: "테스트 분식집에서 " + total + "이에용. 이대로 다녀올까용?",
  lines: [{ label: "김밥 2줄", value: "7,000원" }, { label: "합계", value: total, tone: "strong", divider: true }],
  notes: [],
  primary: { label: "다녀와", action: { do: "confirm" } },
  secondary: { label: "바꿀래", action: { do: "focus" } },
  ...(withEdit ? { editOptions: { label: "옵션 바꾸기" } } : {}),
  consentToken: token,
  expiresAtMs: 4102444800000,
});
const history = [item("e00", { type: "user", text: "김밥 두 줄" }), item("e01", { type: "confirm_card", card: payCard("7,000원", "tok-old") } as StoredChatEvent)];
const CARD_KEY = "e01";
const HIDDEN = { includeHiddenElements: true } as const;

const detail: OptionDetail = {
  kind: "order",
  title: "김밥",
  sub: "3,500원",
  rows: [],
  baseAokrw: (7_000n * WON).toString(),
  options: [
    { id: "eomuk", label: "어묵", price: "+2,500원", amountAokrw: (2_500n * WON).toString(), checked: false, available: true },
    { id: "cheese", label: "치즈", price: "+1,000원", amountAokrw: (1_000n * WON).toString(), checked: false, available: false },
    { id: "egg", label: "계란", price: "+1,000원", amountAokrw: (1_000n * WON).toString(), checked: true, available: true },
  ],
};
const newCard = payCard("9,500원", "tok-new");

function Both() {
  return (
    <>
      <ChatThreadContainer />
      <OrderDetailSheetContainer errandId="e1" cardKey={CARD_KEY} />
    </>
  );
}

describe("주문 옵션 시트 (OrderDetail, DR-70)", () => {
  it("서버 글 그대로 그린다: 제목, 부제, 옵션 줄(켜짐은 서버가 준 체크), 버튼 글은 메뉴 값과 켠 옵션 값의 합계", async () => {
    await renderChatHarness(<Both />, { history, handlers: { "GET /api/errands/e1/order-options": { body: detail } } });
    await waitFor(() => expect(screen.getByRole("header", { name: "김밥" })).toBeTruthy());
    expect(screen.getByText("3,500원")).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: "어묵, +2,500원" })).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: "계란, +1,000원" })).toBeChecked();
    // 7,000 + 계란 1,000
    expect(screen.getByRole("button", { name: "담기 · 8,000원" })).toBeTruthy();
  });

  it("옵션을 켜고 끄면 합계가 바뀐다 (bigint 합). 매진 옵션은 값 자리가 매진이고 눌러도 켜지지 않는다", async () => {
    await renderChatHarness(<Both />, { history, handlers: { "GET /api/errands/e1/order-options": { body: detail } } });
    await waitFor(() => expect(screen.getByRole("button", { name: "담기 · 8,000원" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("checkbox", { name: "어묵, +2,500원" }));
    expect(screen.getByRole("button", { name: "담기 · 10,500원" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("checkbox", { name: "계란, +1,000원" }));
    expect(screen.getByRole("button", { name: "담기 · 9,500원" })).toBeTruthy();
    const soldOut = screen.getByRole("checkbox", { name: "치즈, 매진, 고를 수 없음" });
    expect(soldOut).toBeDisabled();
    await fireEvent.press(soldOut);
    expect(screen.getByRole("button", { name: "담기 · 9,500원" })).toBeTruthy();
  });

  it("담기: POST에 켠 옵션 id만 가고, 응답 카드가 대화의 같은 카드 자리에 들어가며(새 카드가 아니다) 시트는 닫힌다. 돈 길(confirm)은 부르지 않는다", async () => {
    const { app } = await renderChatHarness(<Both />, {
      history,
      handlers: { "GET /api/errands/e1/order-options": { body: detail }, "POST /api/errands/e1/order-options": { body: { card: newCard } } },
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "담기 · 8,000원" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("checkbox", { name: "어묵, +2,500원" }));
    await fireEvent.press(screen.getByRole("checkbox", { name: "계란, +1,000원" }));
    await fireEvent.press(screen.getByRole("button", { name: "담기 · 9,500원" }));
    await waitFor(() => expect(app.mockApi.count("POST /api/errands/e1/order-options")).toBe(1));
    expect(app.mockApi.requests.find((r) => r.key === "POST /api/errands/e1/order-options")?.body).toEqual({ optionIds: ["eomuk"] });
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalledTimes(1));
    // 같은 카드의 값이 바뀌었다: 합계 9,500원이 보이고 옛 7,000원 합계 말은 없다. 카드는 하나다
    await waitFor(() => expect(screen.getByText("테스트 분식집에서 9,500원이에용. 이대로 다녀올까용?", HIDDEN)).toBeTruthy());
    expect(screen.queryByText("테스트 분식집에서 7,000원이에용. 이대로 다녀올까용?", HIDDEN)).toBeNull();
    expect(screen.getAllByText("다녀와", HIDDEN)).toHaveLength(1);
    expect(app.mockApi.count("POST /api/errands/e1/confirm")).toBe(0);
  });

  it("새 카드의 확인은 새 토큰으로 간다 (옛 토큰은 서버에서 죽었다): 담은 뒤 다녀와를 누르면 tok-new", async () => {
    const { app } = await renderChatHarness(<Both />, {
      history,
      handlers: {
        "GET /api/errands/e1/order-options": { body: detail },
        "POST /api/errands/e1/order-options": { body: { card: newCard } },
        "POST /api/errands/e1/confirm": { body: { next: "done" } },
      },
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "담기 · 8,000원" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "담기 · 8,000원" }));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByText("테스트 분식집에서 9,500원이에용. 이대로 다녀올까용?", HIDDEN)).toBeTruthy());
    await fireEvent.press(screen.getAllByText("다녀와", HIDDEN)[0] as never);
    await waitFor(() => expect(app.mockApi.count("POST /api/errands/e1/confirm")).toBe(1));
    expect(app.mockApi.requests.find((r) => r.key === "POST /api/errands/e1/confirm")?.body).toMatchObject({ consentToken: "tok-new" });
  });

  it("담기가 실패하면 시트는 닫히지 않고 글을 다시 읽는다 (자동으로 다시 담지 않는다)", async () => {
    const { app } = await renderChatHarness(<Both />, {
      history,
      handlers: { "GET /api/errands/e1/order-options": { body: detail }, "POST /api/errands/e1/order-options": { status: 409, body: { error: { code: "OFFER_SOLD_OUT", message: "매진" } } } },
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "담기 · 8,000원" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "담기 · 8,000원" }));
    await waitFor(() => expect(app.mockApi.count("POST /api/errands/e1/order-options")).toBe(1));
    await waitFor(() => expect(app.mockApi.count("GET /api/errands/e1/order-options")).toBe(2));
    expect(mockRouter.back).not.toHaveBeenCalled();
    expect(app.mockApi.count("POST /api/errands/e1/order-options")).toBe(1);
    // DR-101: 버튼 위에 실패 한 줄, 다시 누르면 사라지고 다시 시도한다
    expect(screen.getByText("담지 못했어요. 다시 눌러 주세요")).toHaveStyle({ fontSize: 13, color: color.danger });
    // 대화의 카드는 그대로 (옛 값)
    expect(screen.getByText("테스트 분식집에서 7,000원이에용. 이대로 다녀올까용?", HIDDEN)).toBeTruthy();
  });

  it("끊기면 담기는 꺼진다", async () => {
    useOnlineStore.setState({ online: false });
    await renderChatHarness(<Both />, { history, handlers: { "GET /api/errands/e1/order-options": { body: detail } } });
    await waitFor(() => expect(screen.getByRole("header", { name: "김밥" })).toBeTruthy());
    expect(screen.getByRole("button", { name: "담기 · 8,000원" })).toBeDisabled();
  });
});

describe("주문 카드의 글자 버튼 (DR-70)", () => {
  it("editOptions가 있으면 '옵션 바꾸기'가 있고 누르면 시트 길로 간다. 없는 카드(예약, 열차)에는 없다", async () => {
    await renderChatHarness(<ChatThreadContainer />, { history });
    await waitFor(() => expect(screen.getByRole("button", { name: "옵션 바꾸기" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "옵션 바꾸기" }));
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/errands/[id]/order-options", params: { id: "e1", cardKey: CARD_KEY } });
  });

  it("editOptions가 없는 카드에는 글자 버튼이 없다", async () => {
    const plain = [item("e00", { type: "user", text: "시킴" }), item("e01", { type: "confirm_card", card: payCard("7,000원", "t", false) } as StoredChatEvent)];
    await renderChatHarness(<ChatThreadContainer />, { history: plain });
    await waitFor(() => expect(screen.getByText("다녀와")).toBeTruthy());
    expect(screen.queryByRole("button", { name: "옵션 바꾸기" })).toBeNull();
  });

  it("hasOptions가 거짓인 카드(옵션 없는 메뉴)에는 editOptions가 있어도 글자 버튼을 숨긴다 (DR-101)", async () => {
    const none = [item("e00", { type: "user", text: "시킴" }), item("e01", { type: "confirm_card", card: { ...payCard("7,000원", "t"), hasOptions: false } } as StoredChatEvent)];
    await renderChatHarness(<ChatThreadContainer />, { history: none });
    await waitFor(() => expect(screen.getByText("다녀와")).toBeTruthy());
    expect(screen.queryByRole("button", { name: "옵션 바꾸기" })).toBeNull();
  });

  it("누른 뒤(씀)나 지난 카드에는 글자 버튼이 없다", async () => {
    const two = [...history, item("e02", { type: "confirm_card", card: payCard("8,000원", "tok-2") } as StoredChatEvent)];
    await renderChatHarness(<ChatThreadContainer />, { history: two });
    await waitFor(() => expect(screen.getAllByText("다녀와", HIDDEN).length).toBeGreaterThan(0));
    // 같은 심부름의 새 카드가 오면 옛 카드는 지남: 글자 버튼은 맨 아래 살아 있는 카드에만
    expect(screen.getAllByRole("button", { name: "옵션 바꾸기" })).toHaveLength(1);
  });
});
