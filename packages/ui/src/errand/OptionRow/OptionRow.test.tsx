import { color } from "../../tokens";
import { fireEvent, render, screen, userEvent } from "@testing-library/react-native";
import { Text } from "react-native";
import { OptionRow } from "./OptionRow";

const base = { accessibilityLabel: "강남 화로, 자리 있음", onPress: () => undefined };

describe("OptionRow", () => {
  test("버튼이고 라벨은 행 전체 글, 누르면 콜백", async () => {
    const onPress = jest.fn();
    await render(<OptionRow {...base} title="강남 화로" sub="자리 있음" onPress={onPress} />);
    await userEvent.press(screen.getByRole("button", { name: "강남 화로, 자리 있음" }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  test("덮개는 네모다: 혼자 둥근 줄이 아니라 카드나 시트 안 줄 (DR-96)", async () => {
    await render(<OptionRow {...base} title="강남 화로" />);
    expect(screen.getByTestId("press-overlay")).toHaveStyle({ borderTopLeftRadius: 0, borderTopRightRadius: 0, borderBottomLeftRadius: 0, borderBottomRightRadius: 0 });
    expect(screen.getByRole("button")).not.toHaveStyle({ borderRadius: 14 });
  });

  test("이름, 부가 설명, 굵은 줄을 그린다", async () => {
    await render(<OptionRow {...base} icon="reserve" title="강남 화로" sub="자리 있음" strong="보증금 20,000원" />);
    expect(screen.getByText("강남 화로")).toBeTruthy();
    expect(screen.getByText("자리 있음")).toBeTruthy();
    expect(screen.getByText("보증금 20,000원")).toBeTruthy();
  });

  test("children을 넣을 수 있고 높이는 56", async () => {
    await render(
      <OptionRow {...base}>
        <Text>열차</Text>
      </OptionRow>,
    );
    expect(screen.getByText("열차", { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByRole("button")).toHaveStyle({ minHeight: 56 });
  });

  test("진행 중과 비활성에서는 콜백이 없다", async () => {
    const onPress = jest.fn();
    await render(<OptionRow {...base} title="가" onPress={onPress} busy />);
    await userEvent.press(screen.getByRole("button"));
    await render(<OptionRow {...base} title="가" onPress={onPress} disabled />);
    await userEvent.press(screen.getByRole("button"));
    expect(onPress).not.toHaveBeenCalled();
  });

  test("누르는 동안 줄 전체에 ink 6% 덮개, 크기 그대로 (DR-91)", async () => {
    await render(<OptionRow {...base} title="가" />);
    await fireEvent(screen.getByRole("button"), "responderGrant", { nativeEvent: { touches: [], pageX: 0, pageY: 0, locationX: 0, locationY: 0, timestamp: 0 }, persist: () => undefined });
    expect(screen.getByTestId("press-overlay")).toHaveStyle({ opacity: 1, backgroundColor: color.pressOverlay });
  });

  test("안의 부품은 따로 읽히지 않는다", async () => {
    await render(
      <OptionRow {...base}>
        <Text>열차</Text>
      </OptionRow>,
    );
    expect(screen.queryByText("열차")).toBeNull();
    expect(screen.getByText("열차", { includeHiddenElements: true })).toBeTruthy();
  });
});
