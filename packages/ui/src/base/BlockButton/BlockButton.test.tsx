import { Text } from "react-native";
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

  test("md와 sheet 모두 높이 54, 모서리 27 (DR-66)", async () => {
    await render(<BlockButton label="가" onPress={() => undefined} />);
    expect(button()).toHaveStyle({ height: 54, borderRadius: 27 });
    await render(<BlockButton label="나" size="sheet" onPress={() => undefined} />);
    expect(screen.getByRole("button", { name: "나" })).toHaveStyle({ height: size.blockSheetHeight, borderRadius: 27 });
  });

  test("주는 검정, 위험은 빨강", async () => {
    await render(<BlockButton label="가" onPress={() => undefined} />);
    expect(button()).toHaveStyle({ backgroundColor: color.ink });
    await render(<BlockButton label="나" kind="danger" onPress={() => undefined} />);
    expect(screen.getByRole("button", { name: "나" })).toHaveStyle({ backgroundColor: color.danger });
  });

  test("시안 ComponentStates: 비활성은 회색 바탕, 진행 중은 바탕 그대로에 점 3개", async () => {
    await render(<BlockButton label="가" onPress={() => undefined} disabled />);
    expect(button()).toHaveStyle({ backgroundColor: color.skeleton });
    expect(screen.queryAllByTestId("block-dot")).toHaveLength(0);
    await render(<BlockButton label="나" onPress={() => undefined} busy />);
    expect(screen.getByRole("button", { name: "나" })).toHaveStyle({ backgroundColor: color.ink });
    expect(screen.getAllByTestId("block-dot")).toHaveLength(3);
  });

  test("기본은 그림자가 있고 비활성은 없다", async () => {
    const { rerender } = await render(<BlockButton label="주문하기" onPress={() => undefined} />);
    expect(screen.getByRole("button", { name: "주문하기" })).toHaveStyle({ shadowOpacity: 1 });
    await rerender(<BlockButton label="주문하기" disabled onPress={() => undefined} />);
    expect(screen.getByRole("button", { name: "주문하기" })).toHaveStyle({ shadowOpacity: 0, backgroundColor: color.skeleton });
  });

  test("inverse는 흰 바탕 ink 글, inverseOutline은 흰 테두리 1.5 (0.7) 흰 글 (DR-113)", async () => {
    await render(<BlockButton label="가" kind="inverse" onPress={() => undefined} />);
    expect(button()).toHaveStyle({ backgroundColor: color.bg });
    expect(screen.getByText("가")).toHaveStyle({ color: color.ink });
    expect(screen.queryByTestId("block-outline")).toBeNull();
    await render(<BlockButton label="나" kind="inverseOutline" onPress={() => undefined} />);
    expect(screen.getByRole("button", { name: "나" })).toHaveStyle({ backgroundColor: "transparent" });
    expect(screen.getByText("나")).toHaveStyle({ color: color.bg });
    expect(screen.getByTestId("block-outline")).toHaveStyle({ borderWidth: 1.5, borderColor: color.bg, opacity: 0.7 });
  });

  test("leading 그림은 글 왼쪽에 놓이고 버튼 이름은 글만", async () => {
    await render(<BlockButton label="복사했어요" leading={<Text testID="lead">v</Text>} onPress={() => undefined} />);
    expect(screen.getByTestId("lead")).toBeTruthy();
    expect(screen.getByRole("button", { name: "복사했어요" })).toBeTruthy();
  });
});
