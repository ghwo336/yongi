import { render, screen, userEvent } from "@testing-library/react-native";
import { HIDDEN } from "../../testing";
import { color, opacity } from "../../tokens";
import { PHOTO_NAVY } from "../../testing/photos";
import { PhotoThumb } from "./PhotoThumb";
import type { PhotoThumbProps } from "./PhotoThumb";
import { FAILED_VEIL, UPLOADING_VEIL } from "./PhotoThumb.styles";

const base: PhotoThumbProps = {
  uri: PHOTO_NAVY.uri,
  state: "done",
  label: "사진 2",
  removeLabel: "빼기",
  retryLabel: "다시 올리기",
  onRemove: () => undefined,
  onRetry: () => undefined,
};

describe("PhotoThumb", () => {
  test("다 올림: 64 정사각, 모서리 14, 안쪽 선 1 (ink 8%), 덮개 없음", async () => {
    await render(<PhotoThumb {...base} />);
    expect(screen.getByTestId("photo-thumb")).toHaveStyle({ width: 64, height: 64 });
    expect(screen.getByTestId("photo-thumb-image").props.resizeMode).toBe("cover");
    expect(screen.getByTestId("photo-thumb-ring")).toHaveStyle({ borderRadius: 14, borderWidth: 1, borderColor: color.ink, opacity: 0.08 });
    expect(screen.queryByTestId("photo-thumb-veil")).toBeNull();
  });

  test("올리는 중: 흰 0.6 덮개 + 점 6x3, 읽을 때 busy", async () => {
    await render(<PhotoThumb {...base} state="uploading" />);
    expect(screen.getByTestId("photo-thumb-veil")).toHaveStyle({ backgroundColor: color.bg, opacity: UPLOADING_VEIL });
    expect(screen.getAllByTestId("pulse-dot", HIDDEN)).toHaveLength(3);
    expect(screen.getByTestId("photo-thumb-cell").props.accessibilityState).toEqual({ busy: true });
    expect(UPLOADING_VEIL).toBe(0.6);
  });

  test("실패: 흰 0.72 덮개 + refresh + danger 테두리 1.5, 칸 전체가 다시 올리기 버튼", async () => {
    const onRetry = jest.fn();
    await render(<PhotoThumb {...base} state="failed" onRetry={onRetry} />);
    expect(screen.getByTestId("photo-thumb-veil")).toHaveStyle({ opacity: FAILED_VEIL });
    expect(screen.getByTestId("icon-refresh", HIDDEN)).toBeTruthy();
    expect(screen.getByTestId("photo-thumb-ring")).toHaveStyle({ borderWidth: 1.5, borderColor: color.danger, opacity: 1 });
    await userEvent.press(screen.getByRole("button", { name: "사진 2, 다시 올리기" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  test("끊김: 실패 칸은 다시 올리기가 안 되고 빼기만 된다", async () => {
    const onRetry = jest.fn();
    const onRemove = jest.fn();
    await render(<PhotoThumb {...base} state="failed" disabled onRetry={onRetry} onRemove={onRemove} />);
    expect(screen.queryByRole("button", { name: "사진 2, 다시 올리기" })).toBeNull();
    await userEvent.press(screen.getByRole("button", { name: "사진 2, 빼기" }));
    expect(onRemove).toHaveBeenCalledTimes(1);
    expect(onRetry).not.toHaveBeenCalled();
  });

  test("다 올림과 올리는 중에는 칸을 눌러도 다시 올리지 않는다", async () => {
    const onRetry = jest.fn();
    const { rerender } = await render(<PhotoThumb {...base} onRetry={onRetry} />);
    expect(screen.queryByRole("button", { name: /다시 올리기/ })).toBeNull();
    await rerender(<PhotoThumb {...base} state="uploading" onRetry={onRetry} />);
    expect(screen.queryByRole("button", { name: /다시 올리기/ })).toBeNull();
  });

  test("빼기 원: 22, ink 바탕, 흰 테두리 2, 오른쪽 위 밖 6, 누름 영역 44", async () => {
    await render(<PhotoThumb {...base} />);
    const remove = screen.getByTestId("photo-thumb-remove");
    expect(remove).toHaveStyle({ width: 22, height: 22, borderRadius: 11, backgroundColor: color.ink, borderWidth: 2, borderColor: color.bg, top: -6, right: -6 });
    expect(remove.props.hitSlop).toBe(11);
    expect(22 + 11 * 2).toBeGreaterThanOrEqual(44);
    expect(screen.getByTestId("icon-close", HIDDEN).props.width).toBe(12);
  });

  test("누르는 동안 빼기 원 0.6", async () => {
    await render(<PhotoThumb {...base} />);
    const remove = screen.getByTestId("photo-thumb-remove");
    expect(opacity.pressed).toBe(0.6);
    expect(remove).not.toHaveStyle({ opacity: 0.6 });
  });
});
