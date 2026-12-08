import { render, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import { color, radius } from "../../tokens";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import { Sheet, sheetBottomPadding } from "./Sheet";

describe("Sheet", () => {
  test("위 모서리 28, 흰 바탕, 안을 그린다", async () => {
    await render(
      <Sheet onClose={() => undefined}>
        <Text>안</Text>
      </Sheet>,
    );
    expect(screen.getByTestId("sheet")).toHaveStyle({
      backgroundColor: color.bg,
      borderTopLeftRadius: radius.sheetTop,
      borderTopRightRadius: radius.sheetTop,
    });
    expect(screen.getByText("안")).toBeTruthy();
  });

  test("접근성 닫기 동작이 onClose를 부른다", async () => {
    const onClose = jest.fn();
    await render(
      <Sheet onClose={onClose}>
        <Text>안</Text>
      </Sheet>,
    );
    screen.getByTestId("sheet").props.onAccessibilityEscape();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test("아래 여백은 안전 영역 하나: 네이티브가 더하면 0, 아니면 insets.bottom, 안전 영역 0이면 16", () => {
    expect(sheetBottomPadding(34, true)).toBe(0);
    expect(sheetBottomPadding(34, false)).toBe(34);
    expect(sheetBottomPadding(0, true)).toBe(16);
    expect(sheetBottomPadding(0, false)).toBe(16);
  });

  test("iOS에서 홈 표시줄 기기(34)는 부품이 아래를 더하지 않고, 안전 영역 0이면 16", async () => {
    const { rerender } = await render(
      <SafeAreaInsetsContext.Provider value={{ top: 0, left: 0, right: 0, bottom: 34 }}>
        <Sheet onClose={() => undefined}>
          <Text>안</Text>
        </Sheet>
      </SafeAreaInsetsContext.Provider>,
    );
    expect(screen.getByTestId("sheet")).toHaveStyle({ paddingBottom: 0 });
    await rerender(
      <SafeAreaInsetsContext.Provider value={{ top: 0, left: 0, right: 0, bottom: 0 }}>
        <Sheet onClose={() => undefined}>
          <Text>안</Text>
        </Sheet>
      </SafeAreaInsetsContext.Provider>,
    );
    expect(screen.getByTestId("sheet")).toHaveStyle({ paddingBottom: 16 });
  });
});
