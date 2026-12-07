import { act, screen, waitFor } from "@testing-library/react-native";
import type { ChatHistoryItem, ConfirmCard, ErrandView, LiveCardView } from "@yongi/shared";
import { renderChatHarness, item } from "../../../testing/chat";
import { memoryStorage } from "../../../testing/render";
import { resetRouter } from "../../../testing/router";
import { markWindowOpened, resetSignRecord } from "../../sign/sign-record";
import { useOnlineStore } from "../../net/use-online";
import { ChatThreadContainer } from "./ChatThreadContainer";
import { OfflineBannerContainer } from "./OfflineBannerContainer";

jest.mock("expo-router", () => jest.requireActual("../../../testing/router").routerMock);

function Screen() {
  return (
    <>
      <OfflineBannerContainer />
      <ChatThreadContainer />
    </>
  );
}

const confirm = (errandId: string, patch: Partial<ConfirmCard> = {}): ChatHistoryItem["event"] => ({
  type: "confirm_card",
  card: { errandId, action: "pay", variant: "pay", say: "이대로 다녀올까용?", lines: [], notes: [], primary: { label: "다녀와", action: { do: "confirm" } }, consentToken: "tok-" + errandId, expiresAtMs: 1, ...patch },
});
const liveEvent = (errandId: string, state: LiveCardView["state"]): ChatHistoryItem["event"] => ({ type: "live_card", live: { errandId, state, icon: "phone", title: "전화하는 중", sub: "가게에 거는 중", startedAtMs: 1 } });
const errandEvent = (id: string, status: ErrandView["status"]): ChatHistoryItem["event"] => ({
  type: "errand",
  errand: { id, kind: "reservation", status, icon: "calendar", title: "고깃집", sub: "예약", statusTag: { label: "하는 중", tone: "accent" }, struck: false, dayLabel: "오늘" },
});
const NOT_SENT = "돈은 아직 안 나갔어요";
const LATER = "결과는 다시 연결되면 알려 드릴게요";

beforeEach(() => {
  resetRouter();
  resetSignRecord(memoryStorage());
  useOnlineStore.setState({ online: true });
});

async function renderOffline(history: ReturnType<typeof item>[]) {
  const view = await renderChatHarness(<Screen />, { history });
  await waitFor(() => expect(screen.getByText("강남 화로로 해 줘")).toBeTruthy());
  await act(async () => useOnlineStore.setState({ online: false }));
  return view;
}

const mine = item("e0", { type: "user", text: "강남 화로로 해 줘", clientMessageId: "c1" });

describe("끊김 멈춤 카드 (Offline, OfflinePaid)", () => {
  it("아직 안 누른 결제 확인 카드이고 서명 창을 연 적 없으면 돈은 아직 안 나갔어요", async () => {
    await renderOffline([mine, item("e1", confirm("a1"))]);
    await waitFor(() => expect(screen.getByText(NOT_SENT)).toBeTruthy());
    expect(screen.getByText("잠깐 멈췄어요")).toBeTruthy();
    expect(screen.queryByText(LATER)).toBeNull();
  });

  it("전화 확인 카드(아직 안 누름)도 결제 전", async () => {
    await renderOffline([mine, item("e1", confirm("a1", { action: "call", variant: "call" }))]);
    await waitFor(() => expect(screen.getByText(NOT_SENT)).toBeTruthy());
  });

  it("결제 전 카드여도 서명 창을 연 적 있으면 결과는 다시 연결되면 알려 드릴게요", async () => {
    await markWindowOpened("a1");
    await renderOffline([mine, item("e1", confirm("a1"))]);
    await waitFor(() => expect(screen.getByText(LATER)).toBeTruthy());
    expect(screen.queryByText(NOT_SENT)).toBeNull();
  });

  it("다른 심부름의 기록은 영향이 없다", async () => {
    await markWindowOpened("other");
    await renderOffline([mine, item("e1", confirm("a1"))]);
    await waitFor(() => expect(screen.getByText(NOT_SENT)).toBeTruthy());
  });

  it("한도 카드, 취소 카드는 서명 이후 글 (안전한 쪽)", async () => {
    await renderOffline([mine, item("e1", confirm("a1", { action: "limit", variant: "limit" }))]);
    await waitFor(() => expect(screen.getByText(LATER)).toBeTruthy());
    expect(screen.queryByText(NOT_SENT)).toBeNull();
  });

  it("진행 카드(live_card)가 마지막이면 서명 기록과 상관없이 OfflinePaid 글, 카드는 그 자리에서 바뀐다", async () => {
    await renderOffline([mine, item("e1", confirm("a1")), item("e2", liveEvent("a1", "calling"))]);
    await waitFor(() => expect(screen.getByText(LATER)).toBeTruthy());
    expect(screen.getAllByText("잠깐 멈췄어요")).toHaveLength(1);
    expect(screen.queryByText("전화하는 중")).toBeNull();
    expect(screen.queryByText(NOT_SENT)).toBeNull();
  });

  it("버튼이 있는 진행 카드(통화 그만 기다릴래 등)는 그대로 두고 멈춤 카드를 더 붙이지 않는다", async () => {
    const withButton: ChatHistoryItem["event"] = {
      type: "live_card",
      live: { errandId: "a1", state: "calling", icon: "phone", title: "전화하는 중", startedAtMs: 1, callRef: "c1", actions: [{ label: "그만 기다릴래", action: { do: "hangup" } }] },
    };
    await renderOffline([mine, item("e1", withButton)]);
    expect(screen.getByText("전화하는 중")).toBeTruthy();
    expect(screen.getByRole("button", { name: "그만 기다릴래" })).toBeDisabled();
    expect(screen.queryByText("잠깐 멈췄어요")).toBeNull();
    // DR-50: "멈춤" 꼬리표와 끊김 줄, 통화 카드는 시간을 세지 않는다
    expect(screen.getByText("멈춤")).toBeTruthy();
    expect(screen.getByTestId("offline-line")).toBeTruthy(); // 위 Banner와 같은 글이라 줄 자체를 본다
    expect(screen.queryByTestId("live-card-time")).toBeNull();
  });

  it("중고 거래 진행 카드(건넸어 버튼)도 그대로 두고 버튼만 비활성, 멈춤 꼬리표와 마루 체인 줄 (DR-51)", async () => {
    const marketLive: ChatHistoryItem["event"] = {
      type: "live_card",
      live: {
        errandId: "a1",
        state: "waiting",
        icon: "order",
        title: "자전거 거래",
        sub: "상대 용이와 건네는 중",
        market: { dealId: "d1", peerName: "별용이", statusLabel: "건네는 중" },
        actions: [{ label: "건넸어", action: { do: "market", op: "handed", dealId: "d1" } }, { label: "못 만났어", action: { do: "market", op: "not_received", dealId: "d1" } }],
      },
    };
    await renderOffline([mine, item("e1", marketLive)]);
    expect(screen.getByText("자전거 거래")).toBeTruthy();
    expect(screen.getByText("멈춤")).toBeTruthy();
    expect(screen.queryByText("건네는 중")).toBeNull();
    expect(screen.getByText("값은 마루 체인에 안전하게 묶여 있어요")).toBeTruthy();
    expect(screen.getByRole("button", { name: "건넸어" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "못 만났어" })).toBeDisabled();
    expect(screen.queryByText("잠깐 멈췄어요")).toBeNull();
    // 이어지면 서버가 준 카드로 돌아온다
    await act(async () => useOnlineStore.setState({ online: true }));
    await waitFor(() => expect(screen.queryByText("멈춤")).toBeNull());
    expect(screen.getByRole("button", { name: "건넸어" })).not.toBeDisabled();
  });

  it("A가 돈 나가는 중(진행 카드)인데 B의 새 확인 카드가 마지막이면 B도 서명 이후 글", async () => {
    const paying: ChatHistoryItem["event"] = { type: "live_card", live: { errandId: "a", state: "paying", icon: "errands", title: "결제 중", startedAtMs: 1 } };
    await renderOffline([mine, item("e1", confirm("a")), item("e2", paying), item("e3", confirm("b"))]);
    await waitFor(() => expect(screen.getByText(LATER)).toBeTruthy());
    expect(screen.queryByText(NOT_SENT)).toBeNull();
  });

  it("A는 서명 창을 열었고 카드가 아직 살아 있는데 B의 새 확인 카드가 마지막이면 서명 이후 글", async () => {
    await markWindowOpened("a");
    await renderOffline([mine, item("e1", confirm("a")), item("e3", confirm("b"))]);
    await waitFor(() => expect(screen.getByText(LATER)).toBeTruthy());
    expect(screen.queryByText(NOT_SENT)).toBeNull();
  });

  it("A는 끝났고(결과) B의 새 확인 카드가 마지막이면 돈은 아직 안 나갔어요", async () => {
    const done: ChatHistoryItem["event"] = { type: "result", errandId: "a", text: "도착했어용!", receipt: true };
    await renderOffline([mine, item("e1", confirm("a")), item("e2", done), item("e3", confirm("b"))]);
    await waitFor(() => expect(screen.getByText(NOT_SENT)).toBeTruthy());
  });

  it("A도 B도 아직 안 누른 확인 카드이고 기록이 없으면 돈은 아직 안 나갔어요", async () => {
    await renderOffline([mine, item("e1", confirm("a")), item("e3", confirm("b"))]);
    await waitFor(() => expect(screen.getByText(NOT_SENT)).toBeTruthy());
  });

  it("끝난 진행 카드, 다녀옴, 막힘이 마지막이면 Banner만", async () => {
    await renderOffline([mine, item("e1", liveEvent("a1", "done"))]);
    expect(screen.getByText("인터넷이 끊겼어요. 다시 연결되면 이어서 할게용.")).toBeTruthy();
    expect(screen.queryByText("잠깐 멈췄어요")).toBeNull();
  });

  it("결과 말풍선이 카드보다 뒤에 오면 없음", async () => {
    await renderOffline([mine, item("e1", confirm("a1")), item("e2", { type: "result", errandId: "a1", text: "도착했어용!", receipt: true })]);
    expect(screen.queryByText("잠깐 멈췄어요")).toBeNull();
  });

  it("errand 사건이 있으면 그 상태를 쓴다 (running은 서명 이후 글, done이면 없음)", async () => {
    await renderOffline([mine, item("e1", errandEvent("a1", "running"))]);
    await waitFor(() => expect(screen.getByText(LATER)).toBeTruthy());
  });

  it("errand 사건이 끝남이면 Banner만", async () => {
    await renderOffline([mine, item("e1", errandEvent("a1", "done"))]);
    expect(screen.queryByText("잠깐 멈췄어요")).toBeNull();
  });

  it("기록을 못 읽으면 안전한 쪽(서명 열었음)으로 본다", async () => {
    resetSignRecord({ getItemAsync: async () => "깨진 값", setItemAsync: async () => undefined, deleteItemAsync: async () => undefined });
    await renderOffline([mine, item("e1", confirm("a1"))]);
    await waitFor(() => expect(screen.getByText(LATER)).toBeTruthy());
    expect(screen.queryByText(NOT_SENT)).toBeNull();
  });

  it("이어지면 멈춤 카드가 사라진다", async () => {
    await renderOffline([mine, item("e1", confirm("a1"))]);
    await waitFor(() => expect(screen.getByText(NOT_SENT)).toBeTruthy());
    await act(async () => useOnlineStore.setState({ online: true }));
    expect(screen.queryByText("잠깐 멈췄어요")).toBeNull();
  });
});
