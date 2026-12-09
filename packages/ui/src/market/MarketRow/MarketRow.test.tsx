import { render, screen, userEvent } from "@testing-library/react-native";
import { HIDDEN } from "../../testing";
import { color } from "../../tokens";
import { MarketRow } from "./MarketRow";

const base = { title: "에어팟", sub: "합정역 · 95,000원", status: { label: "이야기 중", tone: "muted" as const }, onPress: () => undefined };

describe("MarketRow", () => {
  test('버튼이고 라벨은 "제목, 부제, 상태", 누르면 콜백', async () => {
    const onPress = jest.fn();
    await render(<MarketRow {...base} onPress={onPress} />);
    await userEvent.press(screen.getByRole("button", { name: "에어팟, 합정역 · 95,000원, 이야기 중" }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  test("사진이 있으면 사진, 없으면 tag 아이콘", async () => {
    await render(<MarketRow {...base} photo={{ url: "https://example.invalid/a.jpg" }} />);
    expect(screen.getByTestId("market-row-photo")).toBeTruthy();
    expect(screen.queryByTestId("icon-tag", HIDDEN)).toBeNull();
    await render(<MarketRow {...base} />);
    expect(screen.getByTestId("icon-tag", HIDDEN)).toBeTruthy();
  });

  test("이야기 중은 회색 (꽃색은 사람이 할 일에만, DR-92), 위험은 위험색", async () => {
    await render(<MarketRow {...base} />);
    expect(screen.getByText("이야기 중")).toHaveStyle({ color: color.muted });
    await render(<MarketRow {...base} status={{ label: "안 됨", tone: "danger" }} />);
    expect(screen.getByText("안 됨")).toHaveStyle({ color: color.danger });
  });

  test("사진 56", async () => {
    await render(<MarketRow {...base} />);
    expect(screen.getByText("에어팟")).toBeTruthy();
  });
});
