import { fireEvent, render, screen, userEvent } from "@testing-library/react-native";
import { HIDDEN } from "../../testing";
import { color } from "../../tokens";
import { CardFold } from "./CardFold";
import { PHOTO, PHOTO_RADIUS, ROW_MIN_HEIGHT, ROW_RADIUS } from "./CardFold.styles";

const base = { title: "에어팟 프로 2세대", status: "올렸어요 · 95,000원", accessibilityLabel: "에어팟 프로 2세대, 올렸어요, 95,000원", onPress: () => undefined };

describe("CardFold", () => {
  test("줄 하나가 버튼이고 라벨은 쓰는 쪽이 준 글, 누르면 콜백", async () => {
    const onPress = jest.fn();
    await render(<CardFold {...base} onPress={onPress} />);
    await userEvent.press(screen.getByRole("button", { name: "에어팟 프로 2세대, 올렸어요, 95,000원" }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  test("모양: 회색 바탕, 모서리 16, 높이 52 이상, 제목과 상태 한 줄", async () => {
    await render(<CardFold {...base} />);
    expect(screen.getByTestId("card-fold")).toHaveStyle({ backgroundColor: color.surface, borderRadius: ROW_RADIUS, minHeight: ROW_MIN_HEIGHT, paddingTop: 8, paddingRight: 12, paddingBottom: 8, paddingLeft: 8 });
    expect(screen.getByText("에어팟 프로 2세대").props.numberOfLines).toBe(1);
    expect(screen.getByText("올렸어요 · 95,000원").props.numberOfLines).toBe(1);
    expect(screen.getByText("올렸어요 · 95,000원")).toHaveStyle({ color: color.muted, fontSize: 12, lineHeight: 17 });
  });

  test("사진이 있으면 사진 36 모서리 10, 없으면 tag 아이콘 상자", async () => {
    await render(<CardFold {...base} photo={{ uri: "https://example.invalid/a.jpg" }} />);
    expect(screen.getByTestId("card-fold-photo", HIDDEN)).toBeTruthy();
    expect(screen.getByTestId("card-fold-photo-box", HIDDEN)).toHaveStyle({ width: PHOTO, height: PHOTO, borderRadius: PHOTO_RADIUS });
    expect(screen.queryByTestId("icon-tag", HIDDEN)).toBeNull();
    await render(<CardFold {...base} />);
    expect(screen.getByTestId("icon-tag", HIDDEN)).toBeTruthy();
  });

  test("good는 상태 글이 good 색, 기본은 muted", async () => {
    await render(<CardFold {...base} status="팔았어요 · 85,000원" tone="good" />);
    expect(screen.getByText("팔았어요 · 85,000원")).toHaveStyle({ color: color.good });
  });

  test("진행 중(live)이면 상태 앞 점, 아니면 점 없음", async () => {
    await render(<CardFold {...base} live status="찾는 중" />);
    expect(screen.getByTestId("card-fold-dot", HIDDEN)).toBeTruthy();
    await render(<CardFold {...base} />);
    expect(screen.queryByTestId("card-fold-dot", HIDDEN)).toBeNull();
  });

  test("사진, 점, 오른쪽 chevron은 장식이라 읽기에서 숨긴다", async () => {
    await render(<CardFold {...base} live />);
    expect(screen.getByTestId("card-fold-photo-box", HIDDEN).props.accessibilityElementsHidden).toBe(true);
    expect(screen.getByTestId("card-fold-dot", HIDDEN).props.accessibilityElementsHidden).toBe(true);
    expect(screen.getByTestId("icon-chevron", HIDDEN)).toBeTruthy();
  });

  test("누르는 동안은 줄 덮개 6%가 모서리 16 안에 켜진다", async () => {
    await render(<CardFold {...base} pressed />);
    expect(screen.getByTestId("press-overlay", HIDDEN)).toHaveStyle({ backgroundColor: color.pressOverlay, borderTopLeftRadius: ROW_RADIUS - 0, borderBottomRightRadius: ROW_RADIUS });
  });

  test("긴 제목은 한 줄 말줄임", async () => {
    await render(<CardFold {...base} title="에어팟 프로 2세대 맥세이프 충전 케이스 포함 풀박스 거의 새것" />);
    expect(screen.getByText(/맥세이프/).props.numberOfLines).toBe(1);
  });

  test("사진을 못 읽으면(주소 만료) tag 아이콘 상자로 바뀐다", async () => {
    const photo = { uri: "https://img.test/expired.jpg" };
    await render(<CardFold {...base} photo={photo} />);
    await fireEvent(screen.getByTestId("card-fold-photo", HIDDEN), "error");
    expect(screen.queryByTestId("card-fold-photo", HIDDEN)).toBeNull();
    expect(screen.getByTestId("card-fold-photo-box", HIDDEN)).toBeTruthy();
  });
});
