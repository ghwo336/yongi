import { fireEvent, render, screen, userEvent } from "@testing-library/react-native";
import { HIDDEN } from "../../testing";
import { color } from "../../tokens";
import { PHOTO_BEIGE, PHOTO_GREEN, PHOTO_NAVY } from "../../testing/photos";
import { PhotoViewer } from "./PhotoViewer";
import type { PhotoViewerProps } from "./PhotoViewer";

const photo = (fixture: { uri: string; w: number; h: number }, id: string) => ({ id, uri: fixture.uri, w: fixture.w, h: fixture.h });
const three = [photo(PHOTO_BEIGE, "a"), photo(PHOTO_NAVY, "b"), photo(PHOTO_GREEN, "c")];

const base: PhotoViewerProps = {
  photos: three,
  index: 1,
  onIndexChange: () => undefined,
  sentAtLabel: "12월 8일 오후 12:10",
  closeLabel: "닫기",
  counterLabel: (i, n) => `${i} / ${n}`,
  onClose: () => undefined,
};

describe("PhotoViewer", () => {
  test("검정 바탕, 닫기 44, 가운데 숫자, 아래 점 셋과 보낸 때", async () => {
    await render(<PhotoViewer {...base} />);
    expect(screen.getByTestId("photo-viewer")).toHaveStyle({ backgroundColor: color.black });
    expect(color.black).toBe("#000000");
    expect(screen.getByTestId("photo-viewer-close")).toHaveStyle({ width: 44, height: 44 });
    expect(screen.getByText("2 / 3")).toHaveStyle({ fontSize: 15, color: color.bg });
    expect(screen.getAllByTestId("photo-viewer-dot")).toHaveLength(3);
    expect(screen.getByText("12월 8일 오후 12:10")).toHaveStyle({ fontSize: 13, opacity: 0.7 });
  });

  test("지금 점은 흰색, 나머지는 흰 0.4", async () => {
    await render(<PhotoViewer {...base} />);
    const dots = screen.getAllByTestId("photo-viewer-dot");
    expect(dots[1]).toHaveStyle({ width: 6, height: 6, backgroundColor: color.bg });
    expect(dots[1]).not.toHaveStyle({ opacity: 0.4 });
    expect(dots[0]).toHaveStyle({ opacity: 0.4 });
    expect(dots[2]).toHaveStyle({ opacity: 0.4 });
  });

  test("한 장이면 점과 숫자를 그리지 않는다", async () => {
    await render(<PhotoViewer {...base} photos={[three[0]!]} index={0} />);
    expect(screen.queryByTestId("photo-viewer-dots")).toBeNull();
    expect(screen.queryByTestId("photo-viewer-counter")).toBeNull();
    expect(screen.queryByText(/ \/ /)).toBeNull();
    expect(screen.getByText("12월 8일 오후 12:10")).toBeTruthy();
  });

  test("닫기 버튼이 onClose를 부른다", async () => {
    const onClose = jest.fn();
    await render(<PhotoViewer {...base} onClose={onClose} />);
    await userEvent.press(screen.getByRole("button", { name: "닫기" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test("옆으로 넘겨 멈추면 onIndexChange (같은 쪽이면 부르지 않는다)", async () => {
    const onIndexChange = jest.fn();
    await render(<PhotoViewer {...base} onIndexChange={onIndexChange} />);
    const pager = screen.getByTestId("photo-viewer-pager");
    const width = pager.props.contentOffset.x; // 시험 창 폭 * index
    await fireEvent(pager, "momentumScrollEnd", { nativeEvent: { contentOffset: { x: width, y: 0 } } });
    expect(onIndexChange).not.toHaveBeenCalled();
    await fireEvent(pager, "momentumScrollEnd", { nativeEvent: { contentOffset: { x: width * 2, y: 0 } } });
    expect(onIndexChange).toHaveBeenCalledWith(2);
  });

  test("접근성 동작 다음, 이전이 index를 한 칸 옮긴다 (끝에서는 멈춘다)", async () => {
    const onIndexChange = jest.fn();
    const { rerender } = await render(<PhotoViewer {...base} onIndexChange={onIndexChange} />);
    const root = screen.getByLabelText("2 / 3");
    await fireEvent(root, "accessibilityAction", { nativeEvent: { actionName: "increment" } });
    expect(onIndexChange).toHaveBeenLastCalledWith(2);
    await fireEvent(root, "accessibilityAction", { nativeEvent: { actionName: "decrement" } });
    expect(onIndexChange).toHaveBeenLastCalledWith(0);
    onIndexChange.mockClear();
    await rerender(<PhotoViewer {...base} index={2} onIndexChange={onIndexChange} />);
    await fireEvent(screen.getByLabelText("3 / 3"), "accessibilityAction", { nativeEvent: { actionName: "increment" } });
    expect(onIndexChange).not.toHaveBeenCalled();
  });

  test("사진은 화면 폭에 맞춰 contain, 저장과 공유 버튼은 없다", async () => {
    await render(<PhotoViewer {...base} />);
    expect(screen.getAllByTestId("photo-viewer-image")).toHaveLength(3);
    expect(screen.getAllByTestId("photo-viewer-image")[0]!.props.resizeMode).toBe("contain");
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(screen.getByTestId("icon-close", HIDDEN)).toBeTruthy();
  });
});
