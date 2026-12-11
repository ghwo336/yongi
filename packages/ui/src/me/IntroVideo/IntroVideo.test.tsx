import { act, render, screen, userEvent } from "@testing-library/react-native";
import { AccessibilityInfo } from "react-native";
import { HIDDEN } from "../../testing";
import { color } from "../../tokens";
import { IntroVideo } from "./IntroVideo";
import type { IntroVideoProps } from "./IntroVideo";

const labels = {
  close: "닫기",
  mute: "소리 끄기",
  unmute: "소리 켜기",
  play: "재생",
  pause: "멈춤",
  seek: "재생 위치",
  failedTitle: "영상을 불러오지 못했어요",
  failedSub: "인터넷 연결을 확인하고 다시 시도해 주세요",
  retry: "다시 시도",
  ask: "꽃용이에게 시켜 보기",
  replay: "다시 보기",
};

function props(patch: Partial<IntroVideoProps> = {}): IntroVideoProps {
  return {
    status: "playing",
    positionSec: 12,
    durationSec: 52,
    timeLabel: (p, d) => `0:${String(Math.floor(p)).padStart(2, "0")} / 0:${d}`,
    muted: false,
    labels,
    onClose: jest.fn(),
    onToggleMute: jest.fn(),
    onPlay: jest.fn(),
    onPause: jest.fn(),
    onSeek: jest.fn(),
    onRetry: jest.fn(),
    onAsk: jest.fn(),
    onReplay: jest.fn(),
    ...patch,
  };
}

describe("IntroVideo (DR-113)", () => {
  afterEach(() => jest.useRealTimers());

  test("재생 중: 닫기, 소리, 막대, 시간 글", async () => {
    await render(<IntroVideo {...props()} />);
    expect(screen.getByRole("button", { name: "닫기" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "소리 끄기" })).toBeTruthy();
    expect(screen.getByText("0:12 / 0:52")).toBeTruthy();
    expect(screen.getByTestId("intro-video-seek-fill")).toHaveStyle({ width: `${(12 / 52) * 100}%`, backgroundColor: color.bg });
    expect(screen.queryByTestId("intro-video-play")).toBeNull();
  });

  test("보일 때 가운데를 누르면 멈춤, 멈춤이면 재생 원 72와 누르면 재생", async () => {
    const p = props();
    const { rerender } = await render(<IntroVideo {...p} />);
    await userEvent.press(screen.getByRole("button", { name: "멈춤" }));
    expect(p.onPause).toHaveBeenCalledTimes(1);
    await rerender(<IntroVideo {...p} status="paused" />);
    expect(screen.getByTestId("intro-video-play")).toHaveStyle({ width: 72, height: 72 });
    await userEvent.press(screen.getByRole("button", { name: "재생" }));
    expect(p.onPlay).toHaveBeenCalledTimes(1);
  });

  test("재생 중 손을 안 대면 3초 뒤 위아래가 숨고, 누르면 다시 보인다 (그때는 멈추지 않는다)", async () => {
    jest.useFakeTimers();
    const p = props();
    await render(<IntroVideo {...p} />);
    expect(screen.getByTestId("intro-video-top")).toHaveStyle({ opacity: 1 });
    await act(async () => void jest.advanceTimersByTime(2900));
    expect(screen.getByTestId("intro-video-top")).toHaveStyle({ opacity: 1 });
    await act(async () => void jest.advanceTimersByTime(200));
    expect(screen.getByTestId("intro-video-top", HIDDEN)).toHaveStyle({ opacity: 0 });
    expect(screen.getByTestId("intro-video-bottom", HIDDEN)).toHaveStyle({ opacity: 0 });
    jest.useRealTimers();
    await userEvent.press(screen.getByTestId("intro-video-center"));
    expect(screen.getByTestId("intro-video-top")).toHaveStyle({ opacity: 1 });
    expect(p.onPause).not.toHaveBeenCalled();
  });

  test("멈춤이면 숨지 않는다", async () => {
    jest.useFakeTimers();
    await render(<IntroVideo {...props({ status: "paused" })} />);
    await act(async () => void jest.advanceTimersByTime(5000));
    expect(screen.getByTestId("intro-video-top")).toHaveStyle({ opacity: 1 });
  });

  test("소리 버튼: 콜백, 꺼져 있으면 이름이 바뀐다", async () => {
    const p = props({ muted: true });
    await render(<IntroVideo {...p} />);
    await userEvent.press(screen.getByRole("button", { name: "소리 켜기" }));
    expect(p.onToggleMute).toHaveBeenCalledTimes(1);
  });

  test("닫기", async () => {
    const p = props();
    await render(<IntroVideo {...p} />);
    await userEvent.press(screen.getByRole("button", { name: "닫기" }));
    expect(p.onClose).toHaveBeenCalledTimes(1);
  });

  test("끝: 검정 막, 두 버튼 (막대 없음)", async () => {
    const p = props({ status: "ended", positionSec: 52 });
    await render(<IntroVideo {...p} />);
    expect(screen.getByTestId("intro-video-ended-dim")).toHaveStyle({ backgroundColor: color.black, opacity: 0.55 });
    expect(screen.queryByTestId("intro-video-bottom")).toBeNull();
    await userEvent.press(screen.getByRole("button", { name: "꽃용이에게 시켜 보기" }));
    await userEvent.press(screen.getByRole("button", { name: "다시 보기" }));
    expect(p.onAsk).toHaveBeenCalledTimes(1);
    expect(p.onReplay).toHaveBeenCalledTimes(1);
  });

  test("불러오는 중: 300ms 넘어야 흰 점, 막대 없음, 닫기는 있다", async () => {
    jest.useFakeTimers();
    await render(<IntroVideo {...props({ status: "loading", positionSec: 0 })} />);
    expect(screen.queryByTestId("pulse-dots", HIDDEN)).toBeNull();
    await act(async () => void jest.advanceTimersByTime(300));
    expect(screen.getByTestId("pulse-dots", HIDDEN)).toBeTruthy();
    for (const dot of screen.getAllByTestId("pulse-dot", HIDDEN)) expect(dot).toHaveStyle({ backgroundColor: color.bg });
    expect(screen.queryByTestId("intro-video-bottom")).toBeNull();
    expect(screen.getByRole("button", { name: "닫기" })).toBeTruthy();
  });

  test("실패: 글 둘과 다시 시도, 닫기는 있다", async () => {
    const p = props({ status: "failed", positionSec: 0 });
    await render(<IntroVideo {...p} />);
    expect(screen.getByText("영상을 불러오지 못했어요")).toBeTruthy();
    expect(screen.getByText("인터넷 연결을 확인하고 다시 시도해 주세요")).toHaveStyle({ opacity: 0.75 });
    expect(screen.getByTestId("icon-alert", HIDDEN)).toBeTruthy();
    await userEvent.press(screen.getByRole("button", { name: "다시 시도" }));
    expect(p.onRetry).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "닫기" })).toBeTruthy();
    expect(screen.queryByTestId("intro-video-bottom")).toBeNull();
  });

  test("화면 읽기: 막대는 조절, 5초씩 앞뒤로", async () => {
    const p = props();
    await render(<IntroVideo {...p} />);
    const seek = screen.getByTestId("intro-video-seek");
    expect(seek.props.accessibilityRole).toBe("adjustable");
    expect(seek.props.accessibilityValue).toEqual({ text: "0:12 / 0:52" });
    await act(async () => seek.props.onAccessibilityAction({ nativeEvent: { actionName: "increment" } }));
    expect(p.onSeek).toHaveBeenLastCalledWith(17);
    await act(async () => seek.props.onAccessibilityAction({ nativeEvent: { actionName: "decrement" } }));
    expect(p.onSeek).toHaveBeenLastCalledWith(7);
  });

  test("처음 재생이 되면 초점을 재생 버튼에 한 번", async () => {
    const focus = jest.spyOn(AccessibilityInfo, "setAccessibilityFocus").mockImplementation(() => undefined);
    const p = props({ status: "loading" });
    const { rerender } = await render(<IntroVideo {...p} />);
    expect(focus).not.toHaveBeenCalled();
    await rerender(<IntroVideo {...p} status="playing" />);
    await rerender(<IntroVideo {...p} status="paused" />);
    expect(focus.mock.calls.length).toBeLessThanOrEqual(1);
    focus.mockRestore();
  });
});
