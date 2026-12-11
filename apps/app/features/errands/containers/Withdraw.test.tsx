import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import type { ErrandView } from "@yongi/shared";
import { createTestApp, renderWithApp } from "../../../testing/render";
import { ME } from "../../../testing/chat";
import type { MockHandler } from "../../../testing/mock-api";
import { mockRouter, resetRouter } from "../../../testing/router";
import { useOnlineStore } from "../../net/use-online";
import { ErrandDetailContainer } from "./ErrandDetailContainer";
import { WithdrawSheetContainer } from "./WithdrawSheetContainer";

jest.mock("expo-router", () => jest.requireActual("../../../testing/router").routerMock);

const base: ErrandView = {
  id: "e1",
  kind: "sell",
  status: "waiting_external",
  icon: "tag",
  kindLabel: "중고 팔기",
  title: "마우스 MX Master 3S",
  sub: "물용이와 흥정 중",
  amount: "95,000원",
  statusTag: { label: "흥정 중", tone: "muted", shape: "dot" },
  struck: false,
  dayLabel: "오늘",
  market: {
    side: "seller",
    stage: "haggling",
    needsYou: false,
    changedAtMs: 1,
    threadId: "t1",
    withdraw: { listingId: "l1", title: "마우스 MX Master 3S를 내릴까요?", body: "사려는 사람 찾기를 멈춰요. 돈은 움직이지 않아요. 물용이와 하던 흥정도 접혀요." },
  },
  detail: { headerIcon: "tag", subtitle: "물용이와 흥정 중", steps: [], lines: [{ label: "보여 줄 가격", value: "95,000원", tone: "strong" }, { label: "상태", value: "물용이와 흥정 중" }] },
};
const want: ErrandView = { ...base, kind: "buy", icon: "search", kindLabel: "중고 구하기", title: "닌텐도 스위치 OLED", market: { side: "buyer", stage: "searching", needsYou: false, changedAtMs: 1, withdraw: { wantId: "w1", title: "닌텐도 스위치 OLED 구하기를 그만둘까요?", body: "파는 사람 찾기를 멈춰요. 돈은 움직이지 않아요." } } };
const locked: ErrandView = { ...base, sub: "돈 맡김", market: { side: "seller", stage: "funded", needsYou: false, changedAtMs: 1, withdrawLocked: true } };

beforeEach(() => {
  resetRouter();
  useOnlineStore.setState({ online: true });
});

async function renderIt(ui: React.ReactElement, errand: ErrandView, extra: Record<string, MockHandler> = {}) {
  const app = createTestApp({ handlers: { "GET /api/me": { body: ME }, "GET /api/errands/e1": { body: { errand, cancellable: false } }, "GET /api/market/mine": { body: { listings: [], wants: [], deals: [] } }, ...extra } });
  const view = await renderWithApp(ui, app, { me: ME });
  return { app, ...view };
}

describe("중고 내리기 (DR-112, MarketWithdrawStates)", () => {
  it("상세 맨 아래 danger 매물 내리기, 누르면 확인 시트로", async () => {
    await renderIt(<ErrandDetailContainer id="e1" />, base);
    await waitFor(() => expect(screen.getByRole("button", { name: "매물 내리기" })).toBeTruthy());
    expect(screen.getByText("보여 줄 가격")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "매물 내리기" }));
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/errands/[id]/withdraw", params: { id: "e1" } });
  });

  it("구하기는 구하기 그만두기", async () => {
    await renderIt(<ErrandDetailContainer id="e1" />, want);
    await waitFor(() => expect(screen.getByRole("button", { name: "구하기 그만두기" })).toBeTruthy());
  });

  it("성사 제안 뒤면 버튼 대신 잠금 줄", async () => {
    await renderIt(<ErrandDetailContainer id="e1" />, locked);
    await waitFor(() => expect(screen.getByText("거래가 시작돼서 내릴 수 없어요")).toBeTruthy());
    expect(screen.getByTestId("withdraw-locked")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "매물 내리기" })).toBeNull();
  });

  it("시트: 서버 글 그대로, 내리기는 내리기 API 한 번 (확인 토큰 없음), 성공하면 닫는다", async () => {
    const { app } = await renderIt(<WithdrawSheetContainer id="e1" />, base, { "POST /api/market/listings/l1/withdraw": { status: 204 } });
    await waitFor(() => expect(screen.getByText("마우스 MX Master 3S를 내릴까요?")).toBeTruthy());
    expect(screen.getByText("사려는 사람 찾기를 멈춰요. 돈은 움직이지 않아요. 물용이와 하던 흥정도 접혀요.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "내리기" }));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalledTimes(1));
    expect(app.mockApi.count("POST /api/market/listings/l1/withdraw")).toBe(1);
  });

  it("안 할래요는 서버 호출 없이 닫는다. 구하기 시트의 주 버튼은 그만두기", async () => {
    const { app } = await renderIt(<WithdrawSheetContainer id="e1" />, want);
    await waitFor(() => expect(screen.getByRole("button", { name: "그만두기" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "안 할래요" }));
    expect(mockRouter.back).toHaveBeenCalled();
    expect(app.mockApi.count("POST /api/market/wants/w1/withdraw")).toBe(0);
  });

  it("거래가 시작돼 서버가 거절하면(MARKET_LISTING_CLOSED) 시트를 닫는다. 자동으로 다시 하지 않는다", async () => {
    const { app } = await renderIt(<WithdrawSheetContainer id="e1" />, base, { "POST /api/market/listings/l1/withdraw": { status: 409, body: { error: { code: "MARKET_LISTING_CLOSED", message: "x" } } } });
    await waitFor(() => expect(screen.getByRole("button", { name: "내리기" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "내리기" }));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalledTimes(1));
    expect(app.mockApi.count("POST /api/market/listings/l1/withdraw")).toBe(1);
  });

  it("거절로 닫은 뒤 다시 읽은 상세에 내리기 글이 없어도 닫기는 한 번 (상세 화면까지 닫지 않는다)", async () => {
    const { app } = await renderIt(<WithdrawSheetContainer id="e1" />, base, { "POST /api/market/listings/l1/withdraw": { status: 409, body: { error: { code: "MARKET_LISTING_CLOSED", message: "x" } } } });
    await waitFor(() => expect(screen.getByRole("button", { name: "내리기" })).toBeTruthy());
    app.mockApi.on("GET /api/errands/e1", { body: { errand: locked, cancellable: false } });
    await fireEvent.press(screen.getByRole("button", { name: "내리기" }));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
    await waitFor(() => expect(app.mockApi.count("GET /api/errands/e1")).toBeGreaterThan(1));
    await new Promise((r) => setTimeout(r, 50));
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  it("다른 실패면 시트 그대로, 자동으로 다시 하지 않는다", async () => {
    const { app } = await renderIt(<WithdrawSheetContainer id="e1" />, base, { "POST /api/market/listings/l1/withdraw": { status: 500, body: { error: { code: "INTERNAL", message: "x" } } } });
    await waitFor(() => expect(screen.getByRole("button", { name: "내리기" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "내리기" }));
    await waitFor(() => expect(app.mockApi.count("POST /api/market/listings/l1/withdraw")).toBe(1));
    expect(mockRouter.back).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByRole("button", { name: "내리기" })).not.toBeDisabled());
    expect(app.mockApi.count("POST /api/market/listings/l1/withdraw")).toBe(1);
  });

  it("내리기 글이 없는 상세(잠김)로 열리면 빈 시트를 남기지 않고 닫는다", async () => {
    await renderIt(<WithdrawSheetContainer id="e1" />, locked);
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalledTimes(1));
  });
});
