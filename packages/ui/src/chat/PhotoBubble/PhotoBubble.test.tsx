import { fireEvent, render, screen, userEvent } from "@testing-library/react-native";
import { HIDDEN } from "../../testing";
import { color } from "../../tokens";
import { PHOTO_BEIGE, PHOTO_GREEN, PHOTO_MENU, PHOTO_NAVY, PHOTO_NOTICE } from "../../testing/photos";
import { PhotoBubble, singlePhotoSize } from "./PhotoBubble";
import type { PhotoBubbleProps } from "./PhotoBubble";

const photo = (fixture: { uri: string; w: number; h: number }, id: string) => ({ id, uri: fixture.uri as string | null, w: fixture.w, h: fixture.h });

const base: PhotoBubbleProps = {
  photos: [photo(PHOTO_NOTICE, "a")],
  label: "사진 1장, 크게 보기",
  expiredLabel: "보관 기간이 지난 사진이에요",
  failLabel: "못 불러왔어요",
  retryLabel: "다시 불러오기",
  onOpen: () => undefined,
  onRetry: () => undefined,
};

const four = [photo(PHOTO_BEIGE, "a"), photo(PHOTO_NAVY, "b"), photo(PHOTO_GREEN, "c"), photo(PHOTO_MENU, "d")];

describe("PhotoBubble", () => {
  test("한 장 세로: 긴 변 280 안, 폭 210 안, 비율 그대로", async () => {
    await render(<PhotoBubble {...base} photos={[{ id: "a", uri: PHOTO_NOTICE.uri, w: 900, h: 1200 }]} />);
    expect(screen.getByTestId("photo-bubble-cell-0")).toHaveStyle({ width: 210, height: 280 });
    expect(singlePhotoSize(1200, 1600)).toEqual({ width: 210, height: 280 });
  });

  test("한 장 가로와 아주 긴 세로", () => {
    expect(singlePhotoSize(1600, 1200)).toEqual({ width: 210, height: 158 });
    expect(singlePhotoSize(400, 1600)).toEqual({ width: 70, height: 280 });
    expect(singlePhotoSize(0, 0)).toEqual({ width: 210, height: 210 });
  });

  test("한 장: 모서리 20, 안쪽 선 1 (ink 8%)", async () => {
    await render(<PhotoBubble {...base} />);
    expect(screen.getByTestId("photo-bubble")).toHaveStyle({ borderRadius: 20, alignSelf: "flex-end" });
    expect(screen.getByTestId("photo-bubble-ring")).toHaveStyle({ borderWidth: 1, borderColor: color.ink, opacity: 0.08 });
  });

  test("두 장: 나란히 110x150, 사이 3, 칸 모서리 4", async () => {
    await render(<PhotoBubble {...base} photos={four.slice(0, 2)} label="사진 2장, 크게 보기" />);
    for (const i of [0, 1]) expect(screen.getByTestId(`photo-bubble-cell-${i}`)).toHaveStyle({ width: 110, height: 150, borderRadius: 4 });
  });

  test("세 장: 왼쪽 큰 칸 110x223 + 오른쪽 110x110 둘", async () => {
    await render(<PhotoBubble {...base} photos={four.slice(0, 3)} label="사진 3장, 크게 보기" />);
    expect(screen.getByTestId("photo-bubble-cell-0")).toHaveStyle({ width: 110, height: 223 });
    expect(screen.getByTestId("photo-bubble-cell-1")).toHaveStyle({ width: 110, height: 110 });
    expect(screen.getByTestId("photo-bubble-cell-2")).toHaveStyle({ width: 110, height: 110 });
  });

  test("네 장: 2x2 110", async () => {
    await render(<PhotoBubble {...base} photos={four} label="사진 4장, 크게 보기" />);
    for (const i of [0, 1, 2, 3]) expect(screen.getByTestId(`photo-bubble-cell-${i}`)).toHaveStyle({ width: 110, height: 110 });
  });

  test("말풍선 하나가 버튼 하나로 읽히고, 누른 칸의 순서로 연다", async () => {
    const onOpen = jest.fn();
    await render(<PhotoBubble {...base} photos={four.slice(0, 3)} label="사진 3장, 크게 보기" onOpen={onOpen} />);
    expect(screen.getAllByRole("button", { name: "사진 3장, 크게 보기" })).toHaveLength(1);
    await userEvent.press(screen.getByTestId("photo-bubble-cell-2"));
    expect(onOpen).toHaveBeenCalledWith(2);
    await fireEvent(screen.getByTestId("photo-bubble"), "accessibilityAction", { nativeEvent: { actionName: "activate" } });
    expect(onOpen).toHaveBeenLastCalledWith(0);
  });

  test("보관 기간이 지남: surface 210x120 + image 아이콘 + 글, 누름 없음", async () => {
    const onOpen = jest.fn();
    await render(<PhotoBubble {...base} photos={[{ id: "a", uri: null, w: 900, h: 1200 }]} onOpen={onOpen} />);
    expect(screen.getByTestId("photo-bubble-expired")).toHaveStyle({ width: 210, height: 120, backgroundColor: color.surface, borderRadius: 20 });
    expect(screen.getByTestId("icon-image", HIDDEN)).toBeTruthy();
    expect(screen.getByText("보관 기간이 지난 사진이에요")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  test("못 불러옴: 이미지 오류가 나면 다시 불러오기 칸, 눌러야 onRetry (자동 아님)", async () => {
    const onRetry = jest.fn();
    await render(<PhotoBubble {...base} onRetry={onRetry} />);
    await fireEvent(screen.getByTestId("photo-bubble-image-0"), "error");
    expect(onRetry).not.toHaveBeenCalled();
    expect(screen.getByTestId("photo-bubble-failed")).toHaveStyle({ width: 210, height: 120, backgroundColor: color.surface });
    expect(screen.getByTestId("icon-refresh", HIDDEN)).toBeTruthy();
    expect(screen.getByText("못 불러왔어요")).toBeTruthy();
    await userEvent.press(screen.getByRole("button", { name: "못 불러왔어요, 다시 불러오기" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("photo-bubble")).toBeTruthy();
  });

  test("불러오는 중에는 surface 칸 (점 없음)", async () => {
    await render(<PhotoBubble {...base} />);
    expect(screen.getByTestId("photo-bubble-cell-0")).toHaveStyle({ backgroundColor: color.surface });
    expect(screen.queryByTestId("pulse-dots", HIDDEN)).toBeNull();
  });
});
