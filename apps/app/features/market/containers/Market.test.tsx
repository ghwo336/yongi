import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { color } from "@yongi/ui";
import { createTestApp, renderWithApp } from "../../../testing/render";
import { ME } from "../../../testing/chat";
import type { MockHandler } from "../../../testing/mock-api";
import { emitRemove, mockRouter, pressAndroidBack, resetRouter } from "../../../testing/router";
import { useOnlineStore } from "../../net/use-online";
import { DisputeSheetContainer } from "./DisputeSheetContainer";
import { MyMarketContainer } from "./MyMarketContainer";

jest.mock("expo-router", () => jest.requireActual("../../../testing/router").routerMock);

beforeEach(() => {
  resetRouter();
  useOnlineStore.setState({ online: true });
});

const photo = (id: string) => ({ id, url: "https://img.test/" + id + ".jpg", w: 10, h: 10 });
const listing = (id: string, status: string, title = "에어팟 프로 2세대") => ({ id, errandId: "e" + id, title, body: "b", photos: [photo("p" + id)], priceShown: "95000" + "0".repeat(18), area: "합정", slots: [], status });
const deal = (status = "received", role = "buyer") => ({ id: "d1", role, status, listing: listing("l1", "sold"), peerRef: "pr9", errandId: role === "buyer" ? "eb1" : "e1", peer: { yongiName: "꽃용이", species: "flower", reputation: { deals: 12, stars: 4.9, noShows: 0, verified: true } }, lines: [] });

describe("이의 걸기 시트 (DisputeSheet)", () => {
  async function renderIt(extra: Record<string, MockHandler> = {}) {
    const app = createTestApp({ handlers: { "GET /api/me": { body: ME }, "GET /api/market/deals/d1": { body: deal() }, ...extra } });
    const view = await renderWithApp(<DisputeSheetContainer id="d1" />, app, { me: ME });
    return { app, ...view };
  }

  it("보드 글: 제목, 이유 넷(처음엔 아무것도 안 고름), 글 칸, 사진 도움말, 방패 문장, 이의 걸기 비활성", async () => {
    await renderIt();
    await waitFor(() => expect(screen.getByText("어떤 문제가 있어요?")).toBeTruthy());
    for (const text of ["설명과 달라요", "고장 났어요", "구성품이 없어요", "다른 문제예요", "사진이 있으면 판정이 빨라요", "판정이 끝날 때까지 돈은 그대로 묶여 있어요"]) expect(screen.getByText(text)).toBeTruthy();
    expect(screen.getAllByRole("radio")).toHaveLength(4);
    expect(screen.getByRole("button", { name: "이의 걸기" })).toBeDisabled();
  });

  it("이유를 고르고 이의 걸기: reason, 글, 올린 사진 id만 보내고 성공하면 한 번만 닫는다", async () => {
    const { app } = await renderIt({ "POST /api/market/deals/d1/dispute": { body: deal("disputed") }, "POST /api/market/photos": { body: photo("up1") } });
    app.photos.pick.mockResolvedValue([{ uri: "file:///a.jpg", name: "a.jpg", type: "image/jpeg" }]);
    await waitFor(() => expect(screen.getByRole("radio", { name: "고장 났어요" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("radio", { name: "고장 났어요" }));
    await fireEvent.changeText(screen.getByPlaceholderText("자세히 적어 주세요 (안 적어도 돼요)"), "전원이 안 켜져요");
    await fireEvent.press(screen.getByRole("button", { name: "사진 넣기" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "사진 1" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "이의 걸기" }));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalledTimes(1));
    expect(app.haptics.impactLight).not.toHaveBeenCalled(); // feedback.md 표에 이의 걸기 진동은 없다
    expect(app.mockApi.requests.find((r) => r.key === "POST /api/market/deals/d1/dispute")?.body).toEqual({ reason: "broken", note: "전원이 안 켜져요", photoIds: ["up1"] });
  });

  it("글과 사진은 안 적어도 된다 (이유만)", async () => {
    const { app } = await renderIt({ "POST /api/market/deals/d1/dispute": { body: deal("disputed") } });
    await waitFor(() => expect(screen.getByRole("radio", { name: "설명과 달라요" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("radio", { name: "설명과 달라요" }));
    await fireEvent.press(screen.getByRole("button", { name: "이의 걸기" }));
    await waitFor(() => expect(app.mockApi.count("POST /api/market/deals/d1/dispute")).toBe(1));
    expect(app.mockApi.requests.find((r) => r.key === "POST /api/market/deals/d1/dispute")?.body).toEqual({ reason: "not_as_described" });
  });

  it("기간이 지나(MARKET_DISPUTE_CLOSED) 거절되면 시트를 닫는다, 다른 실패는 시트 그대로", async () => {
    const { app } = await renderIt({ "POST /api/market/deals/d1/dispute": { status: 409, body: { error: { code: "MARKET_DISPUTE_CLOSED", message: "x" } } } });
    await waitFor(() => expect(screen.getByRole("radio", { name: "다른 문제예요" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("radio", { name: "다른 문제예요" }));
    await fireEvent.press(screen.getByRole("button", { name: "이의 걸기" }));
    await waitFor(() => expect(app.mockApi.count("POST /api/market/deals/d1/dispute")).toBe(1));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalledTimes(1));
  });

  it("응답을 못 받고 다시 누르면 같은 키, 내용이 바뀌면 다른 키 (이의 내용에 키가 묶인다)", async () => {
    const keys: string[] = [];
    const { app } = await renderIt({
      "POST /api/market/deals/d1/dispute": ({ headers }) => {
        keys.push(headers["Idempotency-Key"] ?? "");
        throw new TypeError("network lost");
      },
    });
    await waitFor(() => expect(screen.getByRole("radio", { name: "고장 났어요" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("radio", { name: "고장 났어요" }));
    await fireEvent.press(screen.getByRole("button", { name: "이의 걸기" }));
    await waitFor(() => expect(keys).toHaveLength(1));
    await waitFor(() => expect(screen.getByRole("button", { name: "이의 걸기" })).not.toBeDisabled());
    await fireEvent.press(screen.getByRole("button", { name: "이의 걸기" }));
    await waitFor(() => expect(keys).toHaveLength(2));
    expect(keys[0]).toBe(keys[1]);
    await waitFor(() => expect(screen.getByRole("button", { name: "이의 걸기" })).not.toBeDisabled());
    await fireEvent.press(screen.getByRole("radio", { name: "다른 문제예요" }));
    await fireEvent.press(screen.getByRole("button", { name: "이의 걸기" }));
    await waitFor(() => expect(keys).toHaveLength(3));
    expect(keys[2]).not.toBe(keys[0]);
    expect(app.mockApi.count("POST /api/market/deals/d1/dispute")).toBe(3);
  });

  it("서버 오류는 시트 그대로 (다시 보내지 않는다)", async () => {
    const { app } = await renderIt({ "POST /api/market/deals/d1/dispute": { status: 500, body: { error: { code: "INTERNAL", message: "x" } } } });
    await waitFor(() => expect(screen.getByRole("radio", { name: "다른 문제예요" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("radio", { name: "다른 문제예요" }));
    await fireEvent.press(screen.getByRole("button", { name: "이의 걸기" }));
    await waitFor(() => expect(app.mockApi.count("POST /api/market/deals/d1/dispute")).toBe(1));
    await waitFor(() => expect(screen.getByRole("button", { name: "이의 걸기" })).not.toBeDisabled());
    expect(mockRouter.back).not.toHaveBeenCalled();
  });

  it("이미 판정 중이면 시트를 닫는다, 끊김이면 이의 걸기 비활성", async () => {
    await renderIt({ "GET /api/market/deals/d1": { body: deal("disputed") } });
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalledTimes(1));
  });

  it("끊김이면 이의 걸기는 비활성", async () => {
    useOnlineStore.setState({ online: false });
    await renderIt();
    await waitFor(() => expect(screen.getByRole("radio", { name: "고장 났어요" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("radio", { name: "고장 났어요" }));
    expect(screen.getByRole("button", { name: "이의 걸기" })).toBeDisabled();
  });

  it("쓸기로 한 번 닫는다", async () => {
    await renderIt();
    await waitFor(() => expect(screen.getByText("어떤 문제가 있어요?")).toBeTruthy());
    await act(async () => void emitRemove("GO_BACK"));
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  it("안드로이드 뒤로로 한 번 닫는다", async () => {
    await renderIt();
    await waitFor(() => expect(screen.getByText("어떤 문제가 있어요?")).toBeTruthy());
    await act(async () => pressAndroidBack());
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });
});

describe("내 중고 거래 (MyMarket)", () => {
  const rep = { deals: 12, stars: 4.9, noShows: 0, verified: true };
  async function renderIt(mine: unknown, reputation: unknown = rep) {
    const app = createTestApp({ handlers: { "GET /api/me": { body: ME }, "GET /api/market/mine": { body: mine }, "GET /api/market/me/reputation": { body: reputation } } });
    const view = await renderWithApp(<MyMarketContainer />, app, { me: ME });
    return { app, ...view };
  }
  const mine = { listings: [listing("1", "matched"), listing("2", "listed", "게임기"), listing("3", "withdrawn", "내린 물건")], wants: [{ id: "w1", errandId: "ew1", summary: "에어팟 구함", conditions: ["정품"], area: "합정", status: "wanting" }], deals: [{ ...deal("released", "buyer"), price: "85000" + "0".repeat(18) }, { ...deal("released", "seller"), id: "d2", errandId: "e9", listing: listing("9", "sold", "팔린 물건"), price: "70000" + "0".repeat(18) }] };

  it("파는 중 탭: 행(제목, 만날 곳 · 가격, 상태), 내 평판, 자물쇠 문장", async () => {
    await renderIt(mine);
    await waitFor(() => expect(screen.getByText("게임기")).toBeTruthy());
    expect(screen.getAllByText("합정 · 95,000원").length).toBe(2);
    expect(screen.getByText("이야기 중")).toHaveStyle({ color: color.muted });
    expect(screen.getByText("올림")).toBeTruthy();
    expect(screen.queryByText("내린 물건")).toBeNull();
    for (const text of ["내 평판", "거래", "12번", "별점", "4.9", "약속 안 지킴", "0번", "본인 인증됨", "최저가와 최고가는 나만 봐요"]) expect(screen.getByText(text)).toBeTruthy();
  });

  it("부제는 만날 곳이 없으면 가격만 (DR-92)", async () => {
    await renderIt({ ...mine, listings: [{ ...listing("5", "listed", "가방"), area: "" }] });
    await waitFor(() => expect(screen.getByText("가방")).toBeTruthy());
    expect(screen.getByText("95,000원")).toBeTruthy();
  });

  it("행을 누르면 그 심부름 상세, 탭을 바꾸면 구하는 중과 끝난 거래", async () => {
    await renderIt(mine);
    await waitFor(() => expect(screen.getByText("게임기")).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: /게임기/ }));
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/errands/[id]", params: { id: "e2" } });
    await fireEvent.press(screen.getByText("구하는 중"));
    expect(screen.getByText("에어팟 구함")).toBeTruthy();
    await fireEvent.press(screen.getByText("끝난 거래"));
    expect(screen.getByText("내린 물건")).toBeTruthy();
    // 어느 쪽 행이든 내 쪽 심부름(deal.errandId)으로 연다. 사는 쪽은 매물 심부름(판매자 것)이 아니다. 가격은 원 글
    expect(screen.getByText("합정 · 85,000원")).toBeTruthy();
    expect(screen.getByText("합정 · 70,000원")).toBeTruthy();
    // DR-44 상태 글: 구매자 쪽은 샀어요, 판매자 쪽은 팔렸어요
    expect(screen.getByText("샀어요")).toBeTruthy();
    expect(screen.getByText("팔렸어요")).toBeTruthy();
    mockRouter.push.mockClear();
    await fireEvent.press(screen.getByRole("button", { name: /^에어팟 프로 2세대, 합정 · 85,000원/ }));
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/errands/[id]", params: { id: "eb1" } });
    await fireEvent.press(screen.getByRole("button", { name: /팔린 물건/ }));
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/errands/[id]", params: { id: "e9" } });
  });

  it("비었으면 아직 없어요 안내, 거래 0번이면 별점은 아직 없어요", async () => {
    await renderIt({ listings: [], wants: [], deals: [] }, { deals: 0, stars: null, noShows: 0, verified: true });
    await waitFor(() => expect(screen.getAllByText("아직 없어요").length).toBe(2));
    expect(screen.getByText("대화에서 '이거 팔아 줘'라고 말해 보세요")).toBeTruthy();
    expect(screen.getAllByText("아직 없어요").length).toBe(2); // 빈 탭 안내와 별점 값
  });

  it("불러오기 실패는 불러오지 못했어요, 뒤로", async () => {
    const app = createTestApp({ handlers: { "GET /api/me": { body: ME }, "GET /api/market/mine": { status: 500, body: { error: { code: "INTERNAL", message: "x" } } }, "GET /api/market/me/reputation": { body: rep } } });
    await renderWithApp(<MyMarketContainer />, app, { me: ME });
    await waitFor(() => expect(screen.getByText("불러오지 못했어요")).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "뒤로" }));
    expect(mockRouter.back).toHaveBeenCalled();
  });
});

describe("상대 막기 (peerRef)", () => {
  it("막기와 풀기는 거래의 peerRef로만 부른다 (상대 user id 없음)", async () => {
    const app = createTestApp({ handlers: { "POST /api/peer/blocks": { status: 204 }, "DELETE /api/peer/blocks/pr9": { status: 204 } } });
    const { renderHook } = jest.requireActual("@testing-library/react-native");
    const { ServicesProvider } = jest.requireActual("../../../lib/services");
    const { QueryClient, QueryClientProvider } = jest.requireActual("@tanstack/react-query");
    const { usePeerBlocks } = jest.requireActual("../hooks/use-market");
    const client = new QueryClient();
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <ServicesProvider services={app.services}>
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      </ServicesProvider>
    );
    const { result } = await renderHook(() => usePeerBlocks(), { wrapper });
    await act(async () => result.current.block("pr9"));
    await act(async () => result.current.unblock("pr9"));
    expect(app.mockApi.requests.find((r) => r.key === "POST /api/peer/blocks")?.body).toEqual({ peerRef: "pr9" });
    expect(app.mockApi.count("DELETE /api/peer/blocks/pr9")).toBe(1);
  });
});
