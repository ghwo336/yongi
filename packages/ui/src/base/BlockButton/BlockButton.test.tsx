import { render, screen, userEvent } from "@testing-library/react-native";
import { color, size } from "../../tokens";
import { BlockButton } from "./BlockButton";

const button = () => screen.getByRole("button");

describe("BlockButton", () => {
  test("누르면 콜백, 라벨이 접근성 이름", async () => {
    const onPress = jest.fn();
    await render(<BlockButton label="저장" onPress={onPress} />);
    await userEvent.press(screen.getByRole("button", { name: "저장" }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  test("비활성과 진행 중에서는 콜백을 부르지 않는다", async () => {
    const onPress = jest.fn();
    await render(<BlockButton label="저장" onPress={onPress} disabled />);
    await userEvent.press(button());
    await render(<BlockButton label="저장2" onPress={onPress} busy />);
    await userEvent.press(screen.getByRole("button", { name: "저장2" }));
    expect(onPress).not.toHaveBeenCalled();
  });

  test("md 52, sheet 54", async () => {
    await render(<BlockButton label="가" onPress={() => undefined} />);
    expect(button()).toHaveStyle({ height: size.blockHeight, borderRadius: 26 });
    await render(<BlockButton label="나" size="sheet" onPress={() => undefined} />);
    expect(screen.getByRole("button", { name: "나" })).toHaveStyle({ height: size.blockSheetHeight });
  });

  test("주는 검정, 위험은 빨강", async () => {
    await render(<BlockButton label="가" onPress={() => undefined} />);
    expect(button()).toHaveStyle({ backgroundColor: color.ink });
    await render(<BlockButton label="나" kind="danger" onPress={() => undefined} />);
    expect(screen.getByRole("button", { name: "나" })).toHaveStyle({ backgroundColor: color.danger });
  });

  test("시안 ComponentStates: 비활성은 회색 바탕, 진행 중은 바탕 그대로에 점 3개", async () => {
    await render(<BlockButton label="가" onPress={() => undefined} disabled />);
    expect(button()).toHaveStyle({ backgroundColor: color.surface });
    expect(screen.queryAllByTestId("block-dot")).toHaveLength(0);
    await render(<BlockButton label="나" onPress={() => undefined} busy />);
    expect(screen.getByRole("button", { name: "나" })).toHaveStyle({ backgroundColor: color.ink });
    expect(screen.getAllByTestId("block-dot")).toHaveLength(3);
  });
});
