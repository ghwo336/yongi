import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { item, renderChatHarness } from "../../../testing/chat";
import { mockRouter, resetRouter } from "../../../testing/router";
import { useOnlineStore } from "../../net/use-online";
import { ChatThreadContainer } from "./ChatThreadContainer";

jest.mock("expo-router", () => jest.requireActual("../../../testing/router").routerMock);

beforeEach(() => {
  resetRouter();
  useOnlineStore.setState({ online: true });
});

const ask = {
  type: "ask_card" as const,
  options: [
    { id: "o0", title: "강남 화로", sub: "강남역 3번 출구 2분 · ★ 4.6", button: { label: "강남 화로", action: { do: "send" as const, text: "강남 화로" } } },
    { id: "o1", title: "역삼 숯불가", button: { label: "역삼 숯불가", action: { do: "send" as const, text: "역삼 숯불가" } } },
  ],
};

describe("AskCard (DR-38)", () => {
  it("용이 말풍선 아래 선택지 줄: 이름과 부제, 부제 없는 줄도 그린다", async () => {
    await renderChatHarness(<ChatThreadContainer />, {
      history: [item("e00", { type: "user", text: "금요일 저녁에 고깃집 예약해 줘" }), item("e01", { type: "say", messageId: "m1", text: "고깃집 두 곳이 비어 있어용. 어디가 좋아용?" }), item("e02", ask)],
    });
    await waitFor(() => expect(screen.getByText("강남 화로")).toBeTruthy());
    expect(screen.getByText("강남역 3번 출구 2분 · ★ 4.6")).toBeTruthy();
    expect(screen.getByText("역삼 숯불가")).toBeTruthy();
    expect(screen.getByRole("button", { name: "강남 화로, 강남역 3번 출구 2분 · ★ 4.6" })).toBeTruthy();
  });

  it("누르면 그 이름이 내 말로 간다 (send, 심부름 id도 확인 토큰도 없다)", async () => {
    const { requests } = await renderChatHarness(<ChatThreadContainer />, {
      history: [item("e01", { type: "say", messageId: "m1", text: "어디가 좋아용?" }), item("e02", ask)],
    });
    await waitFor(() => expect(screen.getByText("역삼 숯불가")).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "역삼 숯불가" }));
    await waitFor(() => expect(requests.filter((r) => r.method === "POST")).toHaveLength(1));
    const sent = JSON.parse(requests.find((r) => r.method === "POST")?.body ?? "{}") as Record<string, unknown>;
    expect(sent["text"]).toBe("역삼 숯불가");
    expect(Object.keys(sent).sort()).toEqual(["clientMessageId", "text"]); // 심부름 id도 확인 토큰도 없다
    await waitFor(() => expect(screen.getAllByText("역삼 숯불가").length).toBeGreaterThan(1)); // 내 말풍선
  });

  it("이미 답했으면(뒤에 내 말이 있다) 줄은 없어지고 체크 + 고른 답 한 줄만 남는다 (DR-72 씀 모양, 투명도 0.5 아님)", async () => {
    const { requests } = await renderChatHarness(<ChatThreadContainer />, {
      history: [item("e01", { type: "say", messageId: "m1", text: "어디가 좋아용?" }), item("e02", ask), item("e03", { type: "user", text: "강남 화로" })],
    });
    await waitFor(() => expect(screen.getByTestId("ask-card-result")).toBeTruthy());
    expect(screen.getByTestId("ask-card-result").props.accessibilityLabel).toBe("강남 화로");
    expect(screen.getByTestId("icon-check", { includeHiddenElements: true })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "역삼 숯불가" })).toBeNull();
    expect(screen.queryByRole("button", { name: "강남 화로, 강남역 3번 출구 2분 · ★ 4.6" })).toBeNull();
    expect(requests.filter((r) => r.method === "POST")).toHaveLength(0);
  });

  it("선택지가 아닌 말이 이어졌으면 \"답하지 않았어요\" muted, 체크 없음 (DR-72)", async () => {
    await renderChatHarness(<ChatThreadContainer />, {
      history: [item("e01", { type: "say", messageId: "m1", text: "어디가 좋아용?" }), item("e02", ask), item("e03", { type: "user", text: "그냥 아무 데나" })],
    });
    await waitFor(() => expect(screen.getByText("답하지 않았어요")).toBeTruthy());
    expect(screen.getByText("답하지 않았어요")).toHaveStyle({ color: "#5D6660" });
    expect(screen.queryByTestId("icon-check", { includeHiddenElements: true })).toBeNull();
  });

  it("끊기면 눌리지 않는다", async () => {
    const { requests } = await renderChatHarness(<ChatThreadContainer />, { history: [item("e01", { type: "say", messageId: "m1", text: "어디가 좋아용?" }), item("e02", ask)] });
    await waitFor(() => expect(screen.getByText("강남 화로")).toBeTruthy());
    await act(async () => useOnlineStore.setState({ online: false }));
    await waitFor(() => expect(screen.getByRole("button", { name: "강남 화로, 강남역 3번 출구 2분 · ★ 4.6" }).props.accessibilityState?.disabled).toBe(true));
    expect(requests.filter((r) => r.method === "POST")).toHaveLength(0);
  });
});

describe("Checking (DR-43)", () => {
  const checking = { type: "live_card" as const, live: { errandId: "e1", state: "checking" as const, icon: "order" as const, title: "점심, 김밥 외 1개", sub: "주문 서비스", tag: { label: "확인하는 중", tone: "muted" as const }, note: "결제 결과를 기다리고 있어요" } };

  it("꼬리표 \"확인하는 중\"과 점 세 개 한 줄, 다른 줄은 없다", async () => {
    await renderChatHarness(<ChatThreadContainer />, { history: [item("e00", { type: "user", text: "점심 시켜 줘" }), item("e01", checking)] });
    await waitFor(() => expect(screen.getByText("점심, 김밥 외 1개")).toBeTruthy());
    expect(screen.getByText("주문 서비스")).toBeTruthy();
    expect(screen.getByText("확인하는 중")).toBeTruthy();
    expect(screen.getByText("결제 결과를 기다리고 있어요")).toBeTruthy();
    expect(screen.queryByTestId("live-card")).toBeNull();
    expect(screen.queryAllByTestId("kv-row")).toHaveLength(0);
    expect(screen.queryAllByRole("button").filter((b) => b.props.accessibilityLabel !== "점심, 김밥 외 1개, 주문 서비스, 확인하는 중, 결제 결과를 기다리고 있어요")).toHaveLength(0);
  });

  it("같은 심부름의 다음 진행 카드가 오면 그 자리에서 바뀐다", async () => {
    const { push } = await renderChatHarness(<ChatThreadContainer />, { history: [item("e01", checking)] });
    await waitFor(() => expect(screen.getByText("확인하는 중")).toBeTruthy());
    await push({ type: "live_card", live: { errandId: "e1", state: "waiting", icon: "order", title: "점심 들고 오는 중", sub: "주문 서비스, 9,500원", startedAtMs: Date.now() } }, "e02");
    await waitFor(() => expect(screen.getByText("점심 들고 오는 중")).toBeTruthy());
    expect(screen.queryByText("확인하는 중")).toBeNull();
    expect(screen.queryByText("점심, 김밥 외 1개")).toBeNull();
  });

  it("누르면 심부름 상세", async () => {
    await renderChatHarness(<ChatThreadContainer />, { history: [item("e01", checking)] });
    await waitFor(() => expect(screen.getByText("확인하는 중")).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: /점심, 김밥 외 1개/ }));
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/errands/[id]", params: { id: "e1" } });
  });
});

describe("StoreConfirmed (DR-41)", () => {
  const confirmed = {
    type: "live_card" as const,
    live: {
      errandId: "e1",
      state: "confirmed" as const,
      icon: "reserve" as const,
      title: "강남 화로",
      sub: "12월 12일 금요일 저녁 7시 · 2명",
      tag: { label: "예약 됨", tone: "good" as const },
      lines: [{ label: "보증금", value: "20,000원", tone: "strong" as const }, { label: "취소 기한", value: "12월 11일까지", tone: "strong" as const }],
    },
  };

  it("\"예약 됨\" 꼬리표와 보증금, 취소 기한 줄", async () => {
    await renderChatHarness(<ChatThreadContainer />, {
      history: [item("e00", { type: "user", text: "예약해 줘" }), item("e01", { type: "say", messageId: "m1", text: "강남 화로가 예약을 확인했어용. 보증금도 냈어용." }), item("e02", confirmed)],
    });
    await waitFor(() => expect(screen.getByText("예약 됨")).toBeTruthy());
    for (const text of ["강남 화로", "12월 12일 금요일 저녁 7시 · 2명", "보증금", "20,000원", "취소 기한", "12월 11일까지"]) expect(screen.getByText(text)).toBeTruthy();
    expect(screen.queryByTestId("live-card")).toBeNull();
    expect(screen.queryByTestId("status-card-note")).toBeNull();
  });

  it("취소 기한을 모르면 그 줄은 없다", async () => {
    await renderChatHarness(<ChatThreadContainer />, { history: [item("e02", { ...confirmed, live: { ...confirmed.live, lines: [confirmed.live.lines[0]!] } })] });
    await waitFor(() => expect(screen.getByText("예약 됨")).toBeTruthy());
    expect(screen.queryByText("취소 기한")).toBeNull();
  });
});
