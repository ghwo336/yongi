import { fontFamilyFor } from "../../Text";
import { render, screen, userEvent } from "@testing-library/react-native";
import { HIDDEN } from "../../testing";
import { color, species } from "../../tokens";
import { TextButton } from "./TextButton";

describe("TextButton", () => {
  test("누르면 콜백, 라벨이 접근성 이름", async () => {
    const onPress = jest.fn();
    await render(<TextButton label="나중에" onPress={onPress} />);
    await userEvent.press(screen.getByRole("button", { name: "나중에" }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  test("진행 중에는 콜백을 부르지 않는다", async () => {
    const onPress = jest.fn();
    await render(<TextButton label="나중에" onPress={onPress} busy />);
    await userEvent.press(screen.getByRole("button", { name: "나중에" }));
    expect(onPress).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "나중에" })).toBeBusy();
  });

  test("비활성에서는 콜백을 부르지 않는다", async () => {
    const onPress = jest.fn();
    await render(<TextButton label="나중에" onPress={onPress} disabled />);
    await userEvent.press(screen.getByRole("button", { name: "나중에" }));
    expect(onPress).not.toHaveBeenCalled();
  });

  test.each([
    ["muted", color.muted],
    ["ink", color.ink],
    ["danger", color.danger],
    ["accent", species.flower.accent],
  ] as const)("글 색 %s", async (tone, expected) => {
    await render(<TextButton label="글" onPress={() => undefined} tone={tone} />);
    expect(screen.getByText("글")).toHaveStyle({ color: expected });
  });

  test("아이콘은 장식, 위 테두리 줄", async () => {
    await render(<TextButton label="영수증" onPress={() => undefined} icon="shield" topBorder />);
    expect(screen.getByTestId("icon-shield", HIDDEN)).toBeTruthy();
    expect(screen.getByRole("button", { name: "영수증" })).toHaveStyle({ borderTopWidth: 1 });
  });

  test("위 테두리 줄도 터치 영역 44 (높이 40 + hitSlop)", async () => {
    await render(<TextButton label="영수증" onPress={() => undefined} topBorder />);
    const slop = screen.getByRole("button").props.hitSlop as number;
    expect(40 + slop * 2).toBeGreaterThanOrEqual(44);
  });

  test("compact: 높이 36, 글 13/600, 터치 영역은 hitSlop 4로 44 (DR-101)", async () => {
    await render(<TextButton label="더 보기" size="compact" onPress={() => undefined} />);
    const button = screen.getByRole("button", { name: "더 보기" });
    expect(button).toHaveStyle({ minHeight: 36 });
    expect(button.props.hitSlop).toBe(4);
    expect(screen.getByText("더 보기")).toHaveStyle({ fontSize: 13, fontFamily: fontFamilyFor("600") });
  });
  test("strong: 15/600 (DR-112 매물 내리기), danger 색", async () => {
    await render(<TextButton label="매물 내리기" tone="danger" strong onPress={jest.fn()} />);
    expect(screen.getByText("매물 내리기")).toHaveStyle({ fontSize: 15, fontFamily: fontFamilyFor("600"), color: color.danger });
  });
});
