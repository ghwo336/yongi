import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import type { PeerMessageView, PeerThreadDetail, PeerThreadView, PeerWaitingView } from "@yongi/shared";
import { color } from "@yongi/ui";
import { ME } from "../../../testing/chat";
import { createTestApp, renderWithApp } from "../../../testing/render";
import { mockRouter, resetRouter } from "../../../testing/router";
import { useDraftStore } from "../../chat/store/draft-store";
import { useOnlineStore } from "../../net/use-online";
import { applyPeerEvent, peerThreadKey } from "../hooks/use-peers";
import { useChatNavStore } from "../../chat/store/chat-nav-store";
import { PeerListContainer, lastLineOf, timeLabelOf, toRows } from "./PeerListContainer";
import { PeerThreadContainer, endedDate, toItems } from "./PeerThreadContainer";

jest.mock("expo-router", () => jest.requireActual("../../../testing/router").routerMock);

const NOW = 1_800_000_000_000;
const thread = (patch: Partial<PeerThreadView> & { id: string }): PeerThreadView => ({
  errandId: "e-" + patch.id,
  kind: "market",
  kindLabel: "중고 · 파는 중",
  role: "seller",
  theirs: { name: "별용이", species: "star" },
  title: "에어팟 프로 2세대",
  status: "talking",
  updatedAtMs: NOW,
  dateLabel: "12월 9일",
  ...patch,
});
const needs = thread({ id: "t1", status: "needs_you", lastMessage: { from: "theirs", text: "42만 원에 할게요.", atMs: NOW } });
const talking = thread({ id: "t2", updatedAtMs: NOW - 5 * 60_000, title: "아이패드", theirs: { name: "물용이", species: "water" }, lastMessage: { from: "mine", text: "네, 정품이에요.", atMs: NOW - 5 * 60_000 } });

beforeEach(() => {
  resetRouter();
  useOnlineStore.setState({ online: true });
  jest.spyOn(Date, "now").mockReturnValue(NOW);
});
afterEach(() => jest.restoreAllMocks());

async function renderList(threads: PeerThreadView[], done: PeerThreadView[] = []) {
  const app = createTestApp({
    handlers: {
      "GET /api/me": { body: ME },
      "GET /api/peer/threads": ({ url }) => ({ body: { threads: url.searchParams.get("status") === "done" ? done : threads, needsYou: threads.some((t) => t.status === "needs_you") } }),
    },
  });
  return renderWithApp(<PeerListContainer />, app, { me: ME });
}

describe("용이끼리 목록 첫 불러오기 (DR-91)", () => {
  it("300ms를 넘으면 틀은 그대로 줄 뼈대 4개 (점 없음)", async () => {
    const app = createTestApp({ handlers: { "GET /api/me": { body: ME }, "GET /api/peer/threads": () => new Promise(() => undefined) } });
    await renderWithApp(<PeerListContainer />, app, { me: ME });
    expect(screen.queryByTestId("peer-list-skeleton")).toBeNull();
    await waitFor(() => expect(screen.getByTestId("peer-list-skeleton")).toBeTruthy());
    expect(screen.getAllByTestId("skeleton", { hidden: true })).toHaveLength(4 * 5);
    expect(screen.getByLabelText("불러오는 중")).toBeTruthy();
    expect(screen.queryByTestId("content-loading")).toBeNull();
    expect(screen.getByText("진행 중")).toBeTruthy();
  });
});

describe("용이끼리 목록 (PeerList, PeerEmpty)", () => {
  it("진행 중: 내 확인이 필요해요 묶음이 위, 이야기 중이 아래. 아래 자물쇠 안내는 없다", async () => {
    await renderList([needs, talking]);
    await waitFor(() => expect(screen.getByText("에어팟 프로 2세대")).toBeTruthy());
    expect(screen.getByText("내 확인이 필요해요")).toBeTruthy();
    expect(screen.getAllByText("이야기 중").length).toBeGreaterThan(0);
    expect(screen.queryByText(/돈이 오가는/)).toBeNull();
    expect(screen.getByText("별용이: 42만 원에 할게요.")).toBeTruthy();
    expect(screen.getByText("5분 전")).toBeTruthy();
  });

  it("줄을 누르면 이야기 화면으로 간다", async () => {
    await renderList([needs]);
    await waitFor(() => expect(screen.getByText("에어팟 프로 2세대")).toBeTruthy());
    await fireEvent.press(screen.getByText("에어팟 프로 2세대"));
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/peer/[threadId]", params: { threadId: "t1" } });
  });

  it("비었으면 안내와 예시 문장. 문장을 누르면 대화로 가서 입력칸에 글만 넣는다 (보내지 않는다)", async () => {
    await renderList([]);
    await waitFor(() => expect(screen.getByText("안 쓰는 에어팟 팔아 줘")).toBeTruthy());
    expect(screen.queryByTestId("peer-list")).toBeNull();
    expect(screen.queryByText(/나누는 이야기예요/)).toBeNull();
    await fireEvent.press(screen.getByText("안 쓰는 에어팟 팔아 줘"));
    expect(mockRouter.navigate).toHaveBeenCalledWith("/");
    expect(useDraftStore.getState().draft).toBe("안 쓰는 에어팟 팔아 줘");
  });

  it("끝남 탭이 비면 한 줄 안내", async () => {
    await renderList([needs], []);
    await waitFor(() => expect(screen.getByText("에어팟 프로 2세대")).toBeTruthy());
    await fireEvent.press(screen.getByText("끝남"));
    await waitFor(() => expect(screen.getByText("끝난 이야기가 없어요")).toBeTruthy());
  });

  it("때 글, 마지막 말 줄, 묶음", () => {
    expect(timeLabelOf({ updatedAtMs: NOW - 10_000, dateLabel: "x" }, NOW)).toBe("방금");
    expect(timeLabelOf({ updatedAtMs: NOW - 3 * 3_600_000, dateLabel: "x" }, NOW)).toBe("3시간 전");
    expect(timeLabelOf({ updatedAtMs: NOW - 3 * 86_400_000, dateLabel: "12월 6일" }, NOW)).toBe("12월 6일");
    expect(lastLineOf(talking, "꽃용이")).toBe("꽃용이: 네, 정품이에요.");
    expect(lastLineOf(thread({ id: "x" }), "꽃용이")).toBe("");
    expect(toRows([needs, talking], "live").map((r) => (r.kind === "label" ? "# " + r.text : r.key + (r.last ? "!" : "")))).toEqual(["# 내 확인이 필요해요", "t1!", "# 이야기 중", "t2!"]);
    // DR-97: 세 묶음. 거래 중 묶음에 거래 중과 확인 중 줄, 빈 묶음은 제목도 없다
    const trading = thread({ id: "t3", status: "trading" });
    const checking = thread({ id: "t4", status: "checking" });
    expect(toRows([needs, talking, trading, checking], "live").map((r) => (r.kind === "label" ? "# " + r.text : r.key + (r.last ? "!" : "")))).toEqual(["# 내 확인이 필요해요", "t1!", "# 이야기 중", "t2!", "# 거래 중", "t3", "t4!"]);
    expect(toRows([trading], "live").map((r) => (r.kind === "label" ? "# " + r.text : r.key))).toEqual(["# 거래 중", "t3"]);
    expect(toRows([talking], "live").filter((r) => r.kind === "label").map((r) => r.key)).toEqual(["label:이야기 중"]);
    expect(toRows([needs, talking], "done").map((r) => r.key)).toEqual(["t1", "t2"]);
  });
});

const detail = (status: PeerThreadView["status"], extra: Partial<PeerThreadDetail> = {}): PeerThreadDetail => ({
  thread: thread({ id: "t1", status }),
  summary: { title: "에어팟 프로 2세대", tag: "중고 · 내가 파는 중", lines: [{ label: "공개 가격", value: "180,000원" }, { label: "상태", value: "이야기 중" }], privateNote: "내 최저가는 상대 용이에게 보이지 않아요" },
  messages: [
    { id: "m1", from: "theirs", text: "정품 맞나요?", atMs: NOW - 1000, dayLabel: "오늘" },
    { id: "m2", from: "theirs", text: "상자에 일련번호 있어요?", atMs: NOW - 900, dayLabel: "오늘" },
    { id: "m3", from: "mine", text: "네, 정품이에요.", atMs: NOW - 800, dayLabel: "오늘" },
    { id: "m4", from: "system", text: "짝이 생겼어요", atMs: NOW - 700, dayLabel: "오늘" },
  ],
  ...extra,
});

async function renderThread(d: PeerThreadDetail) {
  const app = createTestApp({ handlers: { "GET /api/me": { body: ME }, "GET /api/peer/threads/t1": { body: d } } });
  const view = await renderWithApp(<PeerThreadContainer threadId="t1" />, app, { me: ME });
  return { app, ...view };
}

describe("용이끼리 이야기 (PeerThread, PeerThreadAgreed)", () => {
  it("머리, 요약, 말, 말하기 띠. 사람이 쓰는 칸과 돈 버튼은 없다", async () => {
    await renderThread(detail("talking"));
    await waitFor(() => expect(screen.getByText("정품 맞나요?")).toBeTruthy());
    expect(screen.getByText("별용이와 꽃용이")).toBeTruthy();
    expect(screen.getByText("사람은 보기만 해요")).toBeTruthy();
    expect(screen.getByTestId("peer-summary")).toBeTruthy();
    expect(screen.getByText("오늘")).toBeTruthy();
    expect(screen.getByText("짝이 생겼어요")).toBeTruthy();
    expect(screen.getByRole("button", { name: "꽃용이에게 말하기" })).toBeTruthy();
    expect(screen.queryByTestId("peer-talk-needs")).toBeNull();
    expect(screen.queryByText(/최저가는 \d/)).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "꽃용이에게 말하기" }));
    expect(useDraftStore.getState().contextErrandId).toBe("e-t1");
    expect(mockRouter.navigate).toHaveBeenCalledWith("/");
  });

  it("내 확인 필요: 판이 뜨고 확인하러 가기는 대화로 간다", async () => {
    await renderThread(detail("needs_you"));
    await waitFor(() => expect(screen.getByTestId("peer-talk-needs")).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "확인하러 가기" }));
    expect(mockRouter.navigate).toHaveBeenCalledWith("/");
    // 확인 카드로 스크롤하고 테두리를 켜 달라는 부탁이 남는다
    expect(useChatNavStore.getState().confirmErrandId).toBe(detail("needs_you").thread.errandId);
  });

  it("꽃용이에게 말하기: 대화로 가서 입력칸에 초점을 부탁한다 (글은 없다)", async () => {
    useChatNavStore.setState({ focusComposer: false, confirmErrandId: undefined });
    await renderThread(detail("talking"));
    await fireEvent.press(await screen.findByRole("button", { name: /에게 말하기/ }));
    expect(mockRouter.navigate).toHaveBeenCalledWith("/");
    expect(useChatNavStore.getState().focusComposer).toBe(true);
    expect(useChatNavStore.getState().confirmErrandId).toBeUndefined();
  });

  it("거래 중, 확인 중은 끝난 이야기가 아니다 (띠가 있다)", async () => {
    await renderThread(detail("trading"));
    await waitFor(() => expect(screen.getByTestId("peer-talk-bar")).toBeTruthy());
  });

  it.each([
    ["sold", "거래를 마쳤어요"],
    ["bought", "거래를 마쳤어요"],
    ["refunded", "환불로 끝났어요"],
    ["mismatch", "이야기가 끝났어요"],
    ["closed", "이야기가 끝났어요"],
  ] as const)("끝난 이야기(%s): 띠가 없고 끝났다는 줄만 (%s · 짧은 날짜, DR-97)", async (status, text) => {
    await renderThread(detail(status));
    await waitFor(() => expect(screen.getByText(text + " · " + endedDate(NOW))).toBeTruthy());
    expect(screen.queryByTestId("peer-talk-bar")).toBeNull();
  });

  it("끝난 줄의 날짜는 짧은 꼴(요일 붙음), 해가 다르면 연도 포함", () => {
    const day = Date.UTC(2026, 11, 2, 3, 0, 0); // 2026-12-02 12:00 KST 수요일
    expect(endedDate(day, Date.UTC(2026, 11, 9))).toBe("12월 2일(수)");
    expect(endedDate(day, Date.UTC(2027, 0, 9))).toBe("2026년 12월 2일(수)");
  });

  it("이름은 보내는 쪽이 바뀔 때만, 날짜 줄은 날이 바뀔 때만", () => {
    const items = toItems(detail("talking").messages, { mine: "꽃용이", theirs: "별용이" });
    expect(items.map((i) => (i.kind === "line" ? i.key + ":" + (i.name ?? "-") : i.kind))).toEqual(["day", "m1:별용이", "m2:-", "m3:꽃용이", "system"]);
  });

  it("새 말 사건은 열린 이야기에 한 번만 붙고 상태를 바꾼다", async () => {
    const { queryClient } = await renderThread(detail("talking"));
    await waitFor(() => expect(screen.getByText("정품 맞나요?")).toBeTruthy());
    const message = { id: "m9", from: "theirs" as const, text: "42만 원에 할게요.", atMs: NOW, dayLabel: "오늘" };
    // 상태가 바뀌면 이야기를 다시 읽으니, 붙은 직후 캐시를 본다
    let cached: PeerThreadDetail | undefined;
    await act(async () => {
      applyPeerEvent(queryClient, { threadId: "t1", message, status: "needs_you" });
      applyPeerEvent(queryClient, { threadId: "t1", message });
      cached = queryClient.getQueryData<PeerThreadDetail>(peerThreadKey("t1"));
    });
    expect(cached?.messages.filter((m) => m.id === "m9")).toHaveLength(1);
    expect(cached?.thread.status).toBe("needs_you");
  });
});

describe("흥정 중과 상대 찾는 중 (DR-109, DR-111, PeerListWaiting, PeerHaggle)", () => {
  const haggling = thread({ id: "t5", status: "haggling", lastMessage: { from: "theirs", text: "박스가 없어서 조금만 깎아 주세요.", atMs: NOW, offer: { price: "80,000원" } } });
  const trading = thread({ id: "t6", status: "trading" });
  const waiting: PeerWaitingView[] = [
    { errandId: "w-sell", kind: "sell", title: "캠핑 의자 2개", sub: "중고 팔기 · 40,000원", daysLabel: "2일째", photoUrl: "https://x.test/c.jpg", updatedAtMs: NOW },
    { errandId: "w-buy", kind: "buy", title: "닌텐도 스위치 OLED", sub: "중고 구하기 · 30만 원까지", daysLabel: "5일째", updatedAtMs: NOW },
  ];

  it("묶음 순서: 내 확인, 이야기 중(흥정 중 포함), 거래 중, 상대 찾는 중. 빈 묶음은 숨긴다", () => {
    const keys = (rows: ReturnType<typeof toRows>) => rows.map((r) => (r.kind === "label" ? "# " + r.text : r.key + (r.last ? "!" : "")));
    expect(keys(toRows([needs, talking, haggling, trading], "live", waiting))).toEqual(["# 내 확인이 필요해요", "t1!", "# 이야기 중", "t2", "t5!", "# 거래 중", "t6!", "# 상대 찾는 중", "waiting:w-sell", "waiting:w-buy!"]);
    expect(keys(toRows([], "live", waiting))).toEqual(["# 상대 찾는 중", "waiting:w-sell", "waiting:w-buy!"]);
    expect(keys(toRows([haggling], "done", waiting))).toEqual(["t5!"]);
  });

  it("마지막 말: 흥정 말은 값을 붙이고, 끝남 까닭이 있으면 그 글", () => {
    expect(lastLineOf(haggling, "꽃용이")).toBe("별용이: 박스가 없어서 조금만 깎아 주세요. · 80,000원");
    expect(lastLineOf(thread({ id: "x", status: "closed", endReason: "이대로 팔래를 2시간 안에 안 눌러서 끝났어요", lastMessage: { from: "system", text: "y", atMs: NOW } }), "꽃용이")).toBe("이대로 팔래를 2시간 안에 안 눌러서 끝났어요");
  });

  it("목록: 흥정 중 꼬리표, 상대 찾는 중 줄은 누르면 내 중고 거래 상세", async () => {
    const app = createTestApp({ handlers: { "GET /api/me": { body: ME }, "GET /api/peer/threads": { body: { threads: [haggling], needsYou: false, waiting } } } });
    await renderWithApp(<PeerListContainer />, app, { me: ME });
    await waitFor(() => expect(screen.getByText("캠핑 의자 2개")).toBeTruthy());
    expect(screen.getByText("흥정 중")).toBeTruthy();
    expect(screen.getAllByText("상대 찾는 중").length).toBe(3); // 묶음 제목 + 줄 꼬리표 둘
    expect(screen.getByText("2일째")).toBeTruthy();
    await fireEvent.press(screen.getByText("캠핑 의자 2개"));
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/errands/[id]", params: { id: "w-sell" } });
  });

  it("대화가 없어도 상대 찾는 중 줄이 있으면 빈 안내 대신 목록", async () => {
    const app = createTestApp({ handlers: { "GET /api/me": { body: ME }, "GET /api/peer/threads": { body: { threads: [], needsYou: false, waiting } } } });
    await renderWithApp(<PeerListContainer />, app, { me: ME });
    await waitFor(() => expect(screen.getByText("닌텐도 스위치 OLED")).toBeTruthy());
    expect(screen.queryByText("안 쓰는 에어팟 팔아 줘")).toBeNull();
  });

  it("이야기 화면: 값 칩 (지난 것은 흐림), 받아들임 줄은 check good, 기한 지남 줄은 clock, 그 줄이 있으면 맨 아래 끝 글은 겹쳐 쓰지 않는다", async () => {
    const messages: PeerMessageView[] = [
      { id: "h1", from: "theirs", text: "박스가 없어서 조금 깎아 주실 수 있나요?", atMs: NOW - 900, dayLabel: "오늘", offer: { price: "80,000원" } },
      { id: "h2", from: "mine", text: "상태가 좋아서 이 정도는 받고 싶어요.", atMs: NOW - 800, dayLabel: "오늘", offer: { price: "90,000원", past: true } },
      { id: "h3", from: "theirs", text: "그럼 바로 살게요.", atMs: NOW - 700, dayLabel: "오늘", offer: { price: "85,000원" } },
      { id: "h4", from: "system", text: "꽃용이가 85,000원을 받아들였어요", atMs: NOW - 600, dayLabel: "오늘", icon: "check", tone: "good" },
      { id: "h5", from: "system", text: "확인 시간 2시간이 지나 이야기가 끝났어요 · 12월 9일(수)", atMs: NOW - 500, dayLabel: "오늘", icon: "clock", ends: true },
    ];
    const items = toItems(messages, { mine: "꽃용이", theirs: "별용이" });
    expect(items.filter((i) => i.kind === "line").map((i) => (i.kind === "line" ? i.key + ":" + String(i.past) : ""))).toEqual(["h1:true", "h2:true", "h3:false"]);
    await renderThread(detail("closed", { messages }));
    await waitFor(() => expect(screen.getByText("꽃용이가 85,000원을 받아들였어요")).toBeTruthy());
    expect(screen.getByText("꽃용이가 85,000원을 받아들였어요")).toHaveStyle({ color: color.good });
    expect(screen.getAllByTestId("peer-message-offer", { includeHiddenElements: true })).toHaveLength(3);
    expect(screen.getByText("확인 시간 2시간이 지나 이야기가 끝났어요 · 12월 9일(수)")).toBeTruthy();
    expect(screen.queryByText("이야기가 끝났어요 · " + endedDate(NOW))).toBeNull();
  });
});
