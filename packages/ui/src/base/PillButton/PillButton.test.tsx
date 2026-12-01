import { render, screen, userEvent } from "@testing-library/react-native";
import { color, size } from "../../tokens";
import { PillButton } from "./PillButton";

const press = () => screen.getByRole("button");

describe("PillButton", () => {
  test("누르면 콜백, 라벨이 접근성 이름", async () => {
    const onPress = jest.fn();
    await render(<PillButton label="다녀와" onPress={onPress} />);
    await userEvent.press(screen.getByRole("button", { name: "다녀와" }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  test("진행 중에는 두 번 눌러도 콜백을 부르지 않는다", async () => {
    const onPress = jest.fn();
    await render(<PillButton label="결제" onPress={onPress} busy />);
    await userEvent.press(press());
    await userEvent.press(press());
    expect(onPress).not.toHaveBeenCalled();
    expect(press()).toBeBusy();
  });

  test("비활성에서는 콜백을 부르지 않는다", async () => {
    const onPress = jest.fn();
    await render(<PillButton label="결제" onPress={onPress} disabled />);
    await userEvent.press(press());
    expect(onPress).not.toHaveBeenCalled();
    expect(press()).toBeDisabled();
  });

  test.each([
    ["sm", size.pillSm],
    ["md", size.pillMd],
    ["lg", size.pillLg],
  ] as const)("높이 %s", async (sizeName, expected) => {
    await render(<PillButton label="가" size={sizeName} onPress={() => undefined} />);
    expect(press()).toHaveStyle({ height: expected, borderRadius: expected / 2 });
  });

  test.each([
    ["primary", color.ink],
    ["secondary", color.bg],
    ["plain", color.bg],
    ["dangerSoft", color.surface],
  ] as const)("바탕 %s", async (kind, expected) => {
    await render(<PillButton label="가" kind={kind} onPress={() => undefined} />);
    expect(press()).toHaveStyle({ backgroundColor: expected });
  });

  test("위험 부드러움은 빨강 글자", async () => {
    await render(<PillButton label="취소" kind="dangerSoft" onPress={() => undefined} />);
    expect(screen.getByText("취소")).toHaveStyle({ color: color.danger });
  });

  test.each([
    ["sm", 36],
    ["md", 44],
    ["lg", 50],
  ] as const)("터치 영역 %s는 44 이상", async (sizeName, height) => {
    await render(<PillButton label="가" size={sizeName} onPress={() => undefined} />);
    const slop = screen.getByRole("button").props.hitSlop as number;
    expect(height + slop * 2).toBeGreaterThanOrEqual(44);
  });
});
