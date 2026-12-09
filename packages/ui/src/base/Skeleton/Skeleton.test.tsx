import { act, render, renderHook, screen } from "@testing-library/react-native";
import * as Reanimated from "react-native-reanimated";
import { HIDDEN } from "../../testing";
import { color, motion } from "../../tokens";
import { Skeleton } from "./Skeleton";
import { useSkeletonGate } from "./useSkeletonGate";

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe("Skeleton", () => {
  test("color.skeleton 바탕, 크기와 모서리는 props, 기본 모서리 6", async () => {
    await render(<Skeleton width={140} height={12} />);
    expect(screen.getByTestId("skeleton", HIDDEN)).toHaveStyle({ backgroundColor: color.skeleton, width: 140, height: 12, borderRadius: 6 });
  });

  test("모서리와 퍼센트 너비를 받는다", async () => {
    await render(<Skeleton width="60%" height={40} radius={12} />);
    expect(screen.getByTestId("skeleton", HIDDEN)).toHaveStyle({ width: "60%", borderRadius: 12 });
  });

  test("움직임은 투명도 0.5에서 1 사이, 1.2초 (반짝임 없음)", async () => {
    const timing = jest.spyOn(Reanimated, "withTiming");
    await render(<Skeleton width={10} height={10} />);
    expect(timing.mock.calls.map((call) => [call[0], (call[1] as { duration: number }).duration])).toEqual([
      [motion.skeleton.to, 600],
      [motion.skeleton.from, 600],
    ]);
    expect(motion.skeleton.durationMs).toBe(1200);
  });

  test("정지와 동작 줄이기는 0.6", async () => {
    await render(<Skeleton width={10} height={10} animate={false} />);
    expect(screen.getByTestId("skeleton", HIDDEN)).toHaveStyle({ opacity: 0.6 });
    jest.spyOn(Reanimated, "useReducedMotion").mockReturnValue(true);
    await screen.rerender(<Skeleton width={10} height={11} />);
    expect(screen.getByTestId("skeleton", HIDDEN)).toHaveStyle({ opacity: 0.6 });
  });

  test("장식이라 접근성에서 숨긴다", async () => {
    await render(<Skeleton width={10} height={10} />);
    expect(screen.getByTestId("skeleton", HIDDEN).props.importantForAccessibility).toBe("no-hide-descendants");
  });
});

describe("useSkeletonGate", () => {
  const tick = (ms: number) => act(async () => void jest.advanceTimersByTime(ms));

  test("300ms 안에 끝나면 뼈대를 보이지 않는다", async () => {
    jest.useFakeTimers();
    const { result, rerender } = await renderHook(({ loading }: { loading: boolean }) => useSkeletonGate(loading), { initialProps: { loading: true } });
    await tick(299);
    expect(result.current).toBe(false);
    await rerender({ loading: false });
    await tick(1000);
    expect(result.current).toBe(false);
  });

  test("300ms를 넘으면 뜨고, 한 번 뜨면 최소 500ms 둔다", async () => {
    jest.useFakeTimers();
    const { result, rerender } = await renderHook(({ loading }: { loading: boolean }) => useSkeletonGate(loading), { initialProps: { loading: true } });
    await tick(300);
    expect(result.current).toBe(true);
    await tick(100);
    await rerender({ loading: false });
    expect(result.current).toBe(true);
    await tick(399);
    expect(result.current).toBe(true);
    await tick(1);
    expect(result.current).toBe(false);
  });

  test("500ms가 이미 지났으면 끝나는 대로 내린다", async () => {
    jest.useFakeTimers();
    const { result, rerender } = await renderHook(({ loading }: { loading: boolean }) => useSkeletonGate(loading), { initialProps: { loading: true } });
    await tick(300 + 800);
    await rerender({ loading: false });
    await tick(0);
    expect(result.current).toBe(false);
  });
});
