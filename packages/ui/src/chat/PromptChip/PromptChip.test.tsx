import { render, screen, userEvent } from "@testing-library/react-native";
import { HIDDEN } from "../../testing";
import { color, radius } from "../../tokens";
import { PromptChip } from "./PromptChip";

describe("PromptChip", () => {
  test("버튼이고 문장이 이름, 누르면 콜백", async () => {
    const onPress = jest.fn();
    await render(<PromptChip icon="reserve" text="금요일 저녁 4명 고깃집 잡아 줘" onPress={onPress} />);
    await userEvent.press(screen.getByRole("button", { name: "금요일 저녁 4명 고깃집 잡아 줘" }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  test("회색 바탕에 아이콘 상자", async () => {
    await render(<PromptChip icon="order" text="점심" onPress={() => undefined} />);
    expect(screen.getByRole("button")).toHaveStyle({ backgroundColor: color.surface });
    expect(screen.getByTestId("icon-order", HIDDEN)).toBeTruthy();
  });

  test("모서리는 토큰 panel", async () => {
    await render(<PromptChip icon="order" text="점심" onPress={() => undefined} />);
    expect(screen.getByRole("button")).toHaveStyle({ borderRadius: radius.panel });
  });
});
