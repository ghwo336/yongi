import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import type { ErrandView } from "@yongi/shared";
import type { MockHandler } from "../../../testing/mock-api";
import { createTestApp, renderWithApp } from "../../../testing/render";
import { ME } from "../../../testing/chat";
import { mockRouter, resetRouter } from "../../../testing/router";
import { useOnlineStore } from "../../net/use-online";
import { FlatList } from "react-native";
import { emitTabRepress } from "../../layout/tab-press";
import { ErrandListContainer, toRows } from "./ErrandListContainer";

jest.mock("expo-router", () => jest.requireActual("../../../testing/router").routerMock);

const base = { kind: "order", status: "done", icon: "order", sub: "주문 서비스, 오후 12:10", struck: false, dayLabel: "오늘" } as const;
const lunch: ErrandView = { ...base, id: "e1", title: "점심, 김밥 외 1개", amount: "9,500원", statusTag: { label: "다녀옴", tone: "muted" } };
const coffee: ErrandView = { ...base, id: "e2", title: "아침 커피 구독", sub: "정기 결제, 1주차", amount: "4,500원", statusTag: { label: "다녀옴", tone: "muted" }, dayLabel: "11월 28일" };
const flower: ErrandView = { ...base, id: "e3", title: "꽃다발 주문", sub: "한 번에 쓸 돈 5만 원을 넘었어요", amount: "62,000원", statusTag: { label: "못 감", tone: "danger" }, struck: true, status: "failed", dayLabel: "11월 28일" };
const running: ErrandView = { ...base, id: "e4", kind: "reservation", status: "running", icon: "reserve", title: "강남 화로 예약", sub: "보증금 20,000원 들고 가는 중", statusTag: { label: "하는 중", tone: "accent" }, live: { startedAtMs: Date.now(), note: "가게가 자리 확인하는 중이에용" } };

beforeEach(() => {
  resetRouter();
  useOnlineStore.setState({ online: true });
});

async function renderList(handler: MockHandler) {
  const app = createTestApp({ handlers: { "GET /api/me": { body: ME }, "GET /api/errands": handler } });
  const view = await renderWithApp(<ErrandListContainer />, app, { me: ME });
  return { app, ...view };
}

describe("심부름 내역 (Errands)", () => {
  it("묶음: 하는 중은 위 LiveCard, 나머지는 날짜 묶음 제목 아래 행 (글은 서버 것 그대로)", async () => {
    await renderList({ body: { errands: [running, lunch, coffee, flower] } });
    await waitFor(() => expect(screen.getByText("점심, 김밥 외 1개")).toBeTruthy());
    expect(screen.getByText("심부름")).toBeTruthy();
    for (const tab of ["전체", "하는 중", "다녀옴", "못 감"]) expect(screen.getAllByText(tab).length).toBeGreaterThan(0);
    for (const text of ["강남 화로 예약", "보증금 20,000원 들고 가는 중", "가게가 자리 확인하는 중이에용", "오늘", "9,500원", "11월 28일", "아침 커피 구독", "꽃다발 주문", "62,000원", "못 감"]) expect(screen.getAllByText(text).length).toBeGreaterThan(0);
  });

  it("묶음 만들기: 하는 중 먼저, 연달아 같은 dayLabel은 제목 하나", () => {
    expect(toRows([lunch, running, coffee, flower]).map((row) => (row.kind === "label" ? "# " + row.text : row.errand.id))).toEqual(["# 하는 중", "e4", "# 오늘", "e1", "# 11월 28일", "e2", "e3"]);
  });

  it("지금 탭(심부름 내역)을 다시 누르면 맨 위로 스크롤한다 (다른 탭 다시 누름은 무시)", async () => {
    const spy = jest.spyOn(FlatList.prototype, "scrollToOffset").mockImplementation(() => undefined);
    await renderList({ body: { errands: [lunch] } });
    await waitFor(() => expect(screen.getByText("점심, 김밥 외 1개")).toBeTruthy());
    emitTabRepress("chat");
    expect(spy).not.toHaveBeenCalled();
    emitTabRepress("errands");
    expect(spy).toHaveBeenCalledWith({ offset: 0, animated: true });
    spy.mockRestore();
  });

  it("행을 누르면 상세로 가고 상세를 미리 읽는다", async () => {
    const { app } = await renderList({ body: { errands: [lunch] } });
    app.mockApi.on("GET /api/errands/e1", { body: { errand: lunch, cancellable: false } });
    await waitFor(() => expect(screen.getByText("점심, 김밥 외 1개")).toBeTruthy());
    await fireEvent.press(screen.getByLabelText(/점심, 김밥 외 1개/));
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/errands/[id]", params: { id: "e1" } });
    await waitFor(() => expect(app.mockApi.count("GET /api/errands/e1")).toBe(1));
  });

  it("하는 중 카드를 누르면 상세로", async () => {
    await renderList({ body: { errands: [running] } });
    await waitFor(() => expect(screen.getByText("강남 화로 예약")).toBeTruthy());
    await fireEvent.press(screen.getByLabelText(/강남 화로 예약/));
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/errands/[id]", params: { id: "e4" } });
  });

  it("탭을 바꾸면 그 탭을 읽는다 (탭마다 캐시)", async () => {
    const { app } = await renderList(({ url }) => ({ body: { errands: url.searchParams.get("tab") === "failed" ? [flower] : [lunch] } }));
    await waitFor(() => expect(screen.getByText("점심, 김밥 외 1개")).toBeTruthy());
    await fireEvent.press(screen.getAllByText("못 감")[0]!);
    await waitFor(() => expect(screen.getByText("꽃다발 주문")).toBeTruthy());
    expect(app.mockApi.requests.filter((r) => r.key === "GET /api/errands").map((r) => r.query.tab)).toEqual(["all", "failed"]);
  });

  it("다음 쪽: 끝에 닿으면 cursor로 더 읽어 이어 붙인다", async () => {
    const { app } = await renderList(({ url }) => (url.searchParams.get("cursor") === "c2" ? { body: { errands: [coffee] } } : { body: { errands: [lunch], nextCursor: "c2" } }));
    await waitFor(() => expect(screen.getByText("점심, 김밥 외 1개")).toBeTruthy());
    await act(async () => fireEvent(screen.getByTestId("errand-list"), "endReached"));
    await waitFor(() => expect(screen.getByText("아침 커피 구독")).toBeTruthy());
    expect(app.mockApi.requests.filter((r) => r.key === "GET /api/errands").map((r) => r.query.cursor)).toEqual([undefined, "c2"]);
  });
});

describe("중고 줄과 종류 꼬리표 (DR-110, ErrandsMarket 보드)", () => {
  const market = (id: string, over: Partial<ErrandView> & { needsYou?: boolean; changedAtMs?: number; threadId?: string; stage?: NonNullable<ErrandView["market"]>["stage"] }): ErrandView => {
    const { needsYou, changedAtMs, threadId, stage, ...rest } = over;
    return {
      ...base,
      id,
      kind: "sell",
      status: "waiting_external",
      icon: "tag",
      kindLabel: "중고 팔기",
      title: "물건 " + id,
      sub: "사려는 사람 찾는 중 · 2일째",
      amount: "40,000원",
      statusTag: { label: "찾는 중", tone: "muted", shape: "dot" },
      market: { side: "seller", stage: stage ?? "searching", needsYou: needsYou ?? false, changedAtMs: changedAtMs ?? 0, ...(threadId === undefined ? {} : { threadId }) },
      ...rest,
    };
  };
  const needs = market("m1", { title: "마우스 MX Master 3S", sub: "물용이와 82,000원에 맞췄어요", amount: "82,000원", statusTag: { label: "내 확인 필요", tone: "accent", shape: "pill" }, stage: "agreed", needsYou: true, changedAtMs: 1, thumb: { id: "p1", url: "https://x.test/p1.jpg", w: 10, h: 10 } });
  const haggling = market("m2", { title: "에어팟 프로 2세대", sub: "별용이와 흥정 중 · 상대 80,000원", amount: "95,000원", statusTag: { label: "흥정 중", tone: "muted", shape: "dot" }, stage: "haggling", changedAtMs: 30, threadId: "t9" });
  const waiting = market("m3", { title: "캠핑 의자 2개", changedAtMs: 20 });
  const want = market("m4", { kind: "buy", icon: "search", kindLabel: "중고 구하기", title: "닌텐도 스위치 OLED", sub: "파는 사람 찾는 중 · 5일째", amount: "30만 원까지", changedAtMs: 10 });
  const liveOrder: ErrandView = { ...running, kindLabel: "예약" };

  it("하는 중 탭: 진행 카드가 위 (묶음 제목 없음), 그 아래 중고 묶음. 중고는 내 확인 필요 먼저, 그다음 최근 바뀐 순", () => {
    const rows = toRows([waiting, want, haggling, liveOrder, needs], "running");
    expect(rows.map((row) => (row.kind === "label" ? "# " + row.text : row.errand.id))).toEqual(["e4", "# 중고", "m1", "m2", "m3", "m4"]);
    // 줄 사이 선은 마지막 줄 빼고
    expect(rows.filter((row) => row.kind === "errand" && row.errand.market !== undefined).map((row) => row.kind === "errand" && row.divider === true)).toEqual([true, true, true, false]);
  });

  it("전체 탭은 지금처럼 하는 중 묶음과 날짜 묶음 (중고 줄도 날짜 묶음 안)", () => {
    expect(toRows([liveOrder, needs, lunch], "all").map((row) => (row.kind === "label" ? "# " + row.text : row.errand.id))).toEqual(["# 하는 중", "e4", "# 오늘", "m1", "e1"]);
  });

  it("줄과 진행 카드에 종류 꼬리표, 중고 줄은 사진, 가격, 꼬리표 모양. 심부름 제목이 없다", async () => {
    await renderList(({ url }) => ({ body: { errands: url.searchParams.get("tab") === "running" ? [liveOrder, needs, haggling, want] : [lunch] } }));
    await waitFor(() => expect(screen.getByText("점심, 김밥 외 1개")).toBeTruthy());
    await fireEvent.press(screen.getAllByText("하는 중")[0]!);
    await waitFor(() => expect(screen.getByText("마우스 MX Master 3S")).toBeTruthy());
    expect(screen.getByText("중고")).toBeTruthy();
    expect(screen.getAllByTestId("kind-tag")).toHaveLength(4);
    for (const text of ["예약", "중고 팔기", "중고 구하기", "30만 원까지", "물용이와 82,000원에 맞췄어요", "별용이와 흥정 중 · 상대 80,000원"]) expect(screen.getAllByText(text).length).toBeGreaterThan(0);
    expect(screen.getByTestId("errand-status-pill")).toBeTruthy();
    expect(screen.getAllByTestId("errand-status-dot")).toHaveLength(2);
    expect(screen.getAllByTestId("errand-thumb")).toHaveLength(1);
    expect(screen.queryByText("심부름", { exact: true })).toBeTruthy(); // 화면 제목뿐
  });

  it("흥정 중 줄을 누르면 그 용이끼리 이야기, 다른 중고 줄은 상세", async () => {
    await renderList({ body: { errands: [haggling, waiting] } });
    await waitFor(() => expect(screen.getByText("에어팟 프로 2세대")).toBeTruthy());
    await fireEvent.press(screen.getByLabelText(/에어팟 프로 2세대/));
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/peer/[threadId]", params: { threadId: "t9" } });
    await fireEvent.press(screen.getByLabelText(/캠핑 의자 2개/));
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/errands/[id]", params: { id: "m3" } });
  });
});

describe("빈 상태 (ErrandsEmpty, ErrandsTabEmpty)", () => {
  it("전체 탭이 비었으면 안내와 시키러 가기 (대화 탭으로)", async () => {
    await renderList({ body: { errands: [] } });
    await waitFor(() => expect(screen.getByText("아직 다녀온 심부름이 없어용")).toBeTruthy());
    expect(screen.getByText("대화에서 처음 시켜 보세요")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "시키러 가기" }));
    expect(mockRouter.navigate).toHaveBeenCalledWith("/");
  });

  it("다른 탭이 비었으면 탭별 글만 (설명과 버튼 없음)", async () => {
    await renderList({ body: { errands: [] } });
    await waitFor(() => expect(screen.getByText("아직 다녀온 심부름이 없어용")).toBeTruthy());
    await fireEvent.press(screen.getAllByText("하는 중")[0]!);
    await waitFor(() => expect(screen.getByText("지금 다녀오는 심부름이 없어용")).toBeTruthy());
    expect(screen.queryByRole("button", { name: "시키러 가기" })).toBeNull();
    await fireEvent.press(screen.getAllByText("못 감")[0]!);
    await waitFor(() => expect(screen.getByText("못 간 심부름이 없어용")).toBeTruthy());
    await fireEvent.press(screen.getAllByText("다녀옴")[0]!);
    await waitFor(() => expect(screen.getByText("아직 다녀온 심부름이 없어용")).toBeTruthy());
    expect(screen.queryByText("대화에서 처음 시켜 보세요")).toBeNull();
  });
});

describe("기다림과 실패 (StateLoading, StateFail)", () => {
  it("300ms 안에 끝나면 아무것도 안 보이고, 넘으면 틀은 그대로 뼈대 (점 없음, DR-91)", async () => {
    let release: () => void = () => undefined;
    await renderList(() => new Promise((resolve) => (release = () => resolve({ body: { errands: [lunch] } }))));
    expect(screen.queryByTestId("errand-list-skeleton")).toBeNull();
    expect(screen.getByText("심부름")).toBeTruthy();
    await waitFor(() => expect(screen.getByTestId("errand-list-skeleton")).toBeTruthy());
    expect(screen.getAllByTestId("skeleton", { hidden: true })).toHaveLength(6 * 5);
    expect(screen.getByLabelText("불러오는 중")).toBeTruthy();
    expect(screen.queryByTestId("content-loading")).toBeNull();
    expect(screen.getByText("심부름")).toBeTruthy();
    await act(async () => release());
    // 한 번 뜬 뼈대는 최소 500ms 둔다
    expect(screen.getByTestId("errand-list-skeleton")).toBeTruthy();
    await waitFor(() => expect(screen.getByText("점심, 김밥 외 1개")).toBeTruthy());
    expect(screen.queryByTestId("errand-list-skeleton")).toBeNull();
  });

  it("실패하면 불러오지 못했어요와 다시 시도, 누르면 다시 읽는다", async () => {
    let fail = true;
    const { app } = await renderList(() => (fail ? { status: 500, body: { error: { code: "INTERNAL", message: "x" } } } : { body: { errands: [lunch] } }));
    await waitFor(() => expect(screen.getByText("불러오지 못했어요")).toBeTruthy());
    fail = false;
    await fireEvent.press(screen.getByRole("button", { name: "다시 시도" }));
    await waitFor(() => expect(screen.getByText("점심, 김밥 외 1개")).toBeTruthy());
    expect(app.mockApi.count("GET /api/errands")).toBe(2);
  });

  it("끊김이면 다시 시도는 비활성", async () => {
    useOnlineStore.setState({ online: false });
    await renderList({ status: 500, body: { error: { code: "INTERNAL", message: "x" } } });
    await waitFor(() => expect(screen.getByRole("button", { name: "다시 시도" })).toBeDisabled());
  });
});
