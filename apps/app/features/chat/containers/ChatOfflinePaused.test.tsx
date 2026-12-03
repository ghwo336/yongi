import { act, screen, waitFor } from "@testing-library/react-native";
import type { LiveCardView } from "@yongi/shared";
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

const errandView = (id: string, status: string) => ({ id, kind: "reservation", status, icon: "errands", title: "고깃집", sub: "예약", statusTag: { label: "하는 중", tone: "accent" }, struck: false, dayLabel: "오늘" });
const errandEvent = (id: string, status: string) => ({ type: "errand" as const, errand: errandView(id, status) as never });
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
  it("결제 전이고 서명 창을 연 적 없으면 돈은 아직 안 나갔어요", async () => {
    await renderOffline([mine, item("e1", errandEvent("a1", "awaiting_confirm"))]);
    await waitFor(() => expect(screen.getByText(NOT_SENT)).toBeTruthy());
    expect(screen.getByText("잠깐 멈췄어요")).toBeTruthy();
    expect(screen.queryByText(LATER)).toBeNull();
  });

  it("결제 전이어도 서명 창을 연 적 있으면 결과는 다시 연결되면 알려 드릴게요", async () => {
    await markWindowOpened("a1");
    await renderOffline([mine, item("e1", errandEvent("a1", "awaiting_confirm"))]);
    await waitFor(() => expect(screen.getByText(LATER)).toBeTruthy());
    expect(screen.queryByText(NOT_SENT)).toBeNull();
  });

  it("다른 심부름의 기록은 영향이 없다", async () => {
    await markWindowOpened("other");
    await renderOffline([mine, item("e1", errandEvent("a1", "planning"))]);
    await waitFor(() => expect(screen.getByText(NOT_SENT)).toBeTruthy());
  });

  it("하는 중(결제 뒤)이면 서명 기록과 상관없이 OfflinePaid 글", async () => {
    await renderOffline([mine, item("e1", errandEvent("a1", "running"))]);
    await waitFor(() => expect(screen.getByText(LATER)).toBeTruthy());
  });

  it("진행 중 심부름이 없으면(끝남, 없음) Banner만", async () => {
    await renderOffline([mine, item("e1", errandEvent("a1", "done"))]);
    expect(screen.getByText("인터넷이 끊겼어요. 다시 연결되면 이어서 할게용.")).toBeTruthy();
    expect(screen.queryByText("잠깐 멈췄어요")).toBeNull();
  });

  it("기록을 못 읽으면 안전한 쪽(서명 열었음)으로 본다", async () => {
    resetSignRecord({ getItemAsync: async () => "깨진 값", setItemAsync: async () => undefined, deleteItemAsync: async () => undefined });
    await renderOffline([mine, item("e1", errandEvent("a1", "awaiting_confirm"))]);
    await waitFor(() => expect(screen.getByText(LATER)).toBeTruthy());
    expect(screen.queryByText(NOT_SENT)).toBeNull();
  });

  it("이어지면 멈춤 카드가 사라진다", async () => {
    await renderOffline([mine, item("e1", errandEvent("a1", "awaiting_confirm"))]);
    await waitFor(() => expect(screen.getByText(NOT_SENT)).toBeTruthy());
    await act(async () => useOnlineStore.setState({ online: true }));
    expect(screen.queryByText("잠깐 멈췄어요")).toBeNull();
  });

  it("같은 심부름의 진행 카드가 있으면 그 자리에서 멈춤 카드로 바뀐다 (두 장이 되지 않는다)", async () => {
    const live: LiveCardView = { errandId: "a1", state: "calling", icon: "phone", title: "전화하는 중", sub: "가게에 거는 중", startedAtMs: 1 } as LiveCardView;
    await renderOffline([mine, item("e1", errandEvent("a1", "running")), item("e2", { type: "live_card", live })]);
    await waitFor(() => expect(screen.getByText(LATER)).toBeTruthy());
    expect(screen.getAllByText("잠깐 멈췄어요")).toHaveLength(1);
    expect(screen.queryByText("전화하는 중")).toBeNull();
  });
});
