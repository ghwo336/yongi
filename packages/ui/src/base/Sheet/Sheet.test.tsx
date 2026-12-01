import { render, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import { color, radius } from "../../tokens";
import { Sheet } from "./Sheet";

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
});
