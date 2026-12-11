import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import type * as ReactModule from "react";
import type * as RN from "react-native";
import { AccessibilityInfo } from "react-native";
import { ME } from "../../../testing/chat";
import { createTestApp, INTRO_VIDEO_TEST_URL, renderWithApp } from "../../../testing/render";
import { mockRouter, resetRouter } from "../../../testing/router";
import { useChatNavStore } from "../../chat/store/chat-nav-store";
import { IntroVideoContainer } from "./IntroVideoContainer";

jest.mock("expo-router", () => jest.requireActual("../../../testing/router").routerMock);

type Listener = (payload: Record<string, unknown>) => void;

/** expo-video 목: 재생기 하나. 사건은 시험이 `emit`으로 낸다 (네이티브 재생기는 jest에 없다). */
class MockPlayer {
  source: unknown;
  loop = true;
  muted = true;
  currentTime = 0;
  timeUpdateEventInterval = 0;
  play = jest.fn();
  pause = jest.fn();
  replace = jest.fn((source: unknown) => {
    this.source = source;
  });
  private listeners = new Map<string, Set<Listener>>();
  constructor(source: unknown) {
    this.source = source;
  }
  addListener(name: string, listener: Listener) {
    const set = this.listeners.get(name) ?? new Set<Listener>();
    set.add(listener);
    this.listeners.set(name, set);
    return { remove: () => void set.delete(listener) };
  }
  emit(name: string, payload: Record<string, unknown> = {}) {
    for (const listener of this.listeners.get(name) ?? []) listener(payload);
  }
}

const players: MockPlayer[] = [];
jest.mock("expo-video", () => {
  const { useRef } = jest.requireActual<typeof ReactModule>("react");
  const { View } = jest.requireActual<typeof RN>("react-native");
  return {
    useVideoPlayer: (source: unknown, setup?: (p: MockPlayer) => void) => {
      const ref = useRef<MockPlayer | null>(null);
      if (ref.current === null) {
        ref.current = new MockPlayer(source);
        players.push(ref.current);
        setup?.(ref.current);
      }
      return ref.current;
    },
    VideoView: (props: { testID?: string }) => <View testID={props.testID} />,
  };
});

const player = (): MockPlayer => {
  const last = players[players.length - 1];
  if (last === undefined) throw new Error("재생기가 없다");
  return last;
};

beforeEach(() => {
  resetRouter();
  players.length = 0;
  useChatNavStore.setState({ focusComposer: false });
});

async function renderIntro(url: string = INTRO_VIDEO_TEST_URL) {
  const app = createTestApp({ handlers: { "GET /api/me": { body: ME } } });
  app.services.introVideoUrl = url;
  const view = await renderWithApp(<IntroVideoContainer />, app, { me: ME });
  return { app, ...view };
}

describe("용이 소개 영상 (IntroVideo, DR-113)", () => {
  it("서버 주소로 처음부터 자동 재생, 소리 켬, 반복 없음. 열면 영상 설명을 한 번 알린다", async () => {
    const say = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => undefined);
    await renderIntro();
    expect(player().source).toBe(INTRO_VIDEO_TEST_URL);
    expect(player().play).toHaveBeenCalledTimes(1);
    expect(player().muted).toBe(false);
    expect(player().loop).toBe(false);
    expect(say).toHaveBeenCalledTimes(1);
    expect(say).toHaveBeenCalledWith(
      "용이 소개 영상, 52초. 말로 시키면 용이가 주문, 예약, 기차표, 가게 전화, 중고 거래를 대신 다녀와요. 돈은 정한 한도 안에서만 쓰고, 넘으면 먼저 물어봐요.",
    );
    say.mockRestore();
  });

  it("주소가 비면 재생기 없이 바로 실패 모양 (닫기는 있다)", async () => {
    await renderIntro("");
    expect(screen.getByText("영상을 불러오지 못했어요")).toBeTruthy();
    expect(screen.getByText("인터넷 연결을 확인하고 다시 시도해 주세요")).toBeTruthy();
    expect(screen.queryByTestId("intro-video-view")).toBeNull();
    expect(player().source).toBeNull();
    expect(player().play).toHaveBeenCalled(); // 소스가 없으면 재생기는 아무것도 하지 않는다
    await fireEvent.press(screen.getByRole("button", { name: "다시 시도" }));
    expect(player().replace).not.toHaveBeenCalled();
    expect(screen.getByText("영상을 불러오지 못했어요")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "닫기" }));
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  it("불러오는 중 → 재생 중 (시간 글은 0:00 / 0:52), 시간이 흐르면 글이 따라간다", async () => {
    await renderIntro();
    expect(screen.queryByText(/\/ 0:52/)).toBeNull();
    await act(async () => player().emit("statusChange", { status: "readyToPlay" }));
    expect(screen.getByText("0:00 / 0:52")).toBeTruthy();
    await act(async () => player().emit("timeUpdate", { currentTime: 12.4 }));
    expect(screen.getByText("0:12 / 0:52")).toBeTruthy();
  });

  it("재생기 오류는 실패 모양, 다시 시도는 같은 주소로 다시 싣는다", async () => {
    await renderIntro();
    await act(async () => player().emit("statusChange", { status: "error", error: { message: "x" } }));
    expect(screen.getByText("영상을 불러오지 못했어요")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "다시 시도" }));
    expect(player().replace).toHaveBeenCalledWith(INTRO_VIDEO_TEST_URL);
    expect(player().play).toHaveBeenCalledTimes(2);
    expect(screen.queryByText("영상을 불러오지 못했어요")).toBeNull();
  });

  it("가운데를 누르면 멈춤, 다시 누르면 재생. 소리 버튼은 소리를 끄고 켠다", async () => {
    await renderIntro();
    await act(async () => player().emit("statusChange", { status: "readyToPlay" }));
    await fireEvent.press(screen.getByRole("button", { name: "멈춤" }));
    expect(player().pause).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("intro-video-play")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "재생" }));
    expect(player().play).toHaveBeenCalledTimes(2);
    await fireEvent.press(screen.getByRole("button", { name: "소리 끄기" }));
    expect(player().muted).toBe(true);
    await fireEvent.press(screen.getByRole("button", { name: "소리 켜기" }));
    expect(player().muted).toBe(false);
  });

  it("끝: 내 용이 이름으로 시켜 보기 → 대화 탭 입력칸 초점, 다시 보기 → 처음부터", async () => {
    await renderIntro();
    await act(async () => player().emit("statusChange", { status: "readyToPlay" }));
    await act(async () => player().emit("timeUpdate", { currentTime: 52 }));
    await act(async () => player().emit("playToEnd"));
    await waitFor(() => expect(screen.getByRole("button", { name: "꽃용이에게 시켜 보기" })).toBeTruthy());
    expect(screen.getByTestId("intro-video-ended-dim")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "다시 보기" }));
    expect(player().currentTime).toBe(0);
    expect(player().play).toHaveBeenCalledTimes(2);
    expect(screen.queryByTestId("intro-video-ended-dim")).toBeNull();
    expect(screen.getByText("0:00 / 0:52")).toBeTruthy();

    await act(async () => player().emit("playToEnd"));
    await fireEvent.press(screen.getByRole("button", { name: "꽃용이에게 시켜 보기" }));
    expect(useChatNavStore.getState().focusComposer).toBe(true);
    expect(mockRouter.navigate).toHaveBeenCalledWith("/");
  });

  it("막대를 끌면 그 자리로 (화면 읽기 조절도 같은 길)", async () => {
    await renderIntro();
    await act(async () => player().emit("statusChange", { status: "readyToPlay" }));
    await act(async () => player().emit("timeUpdate", { currentTime: 20 }));
    const seek = screen.getByTestId("intro-video-seek");
    await act(async () => seek.props.onAccessibilityAction({ nativeEvent: { actionName: "increment" } }));
    expect(player().currentTime).toBe(25);
    expect(screen.getByText("0:25 / 0:52")).toBeTruthy();
  });
});
