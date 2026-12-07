import { render, screen, userEvent } from "@testing-library/react-native";
import { color } from "../../tokens";
import { SlotChip } from "./SlotChip";

describe("SlotChip", () => {
  test("라디오로 읽히고 고르면 ink 바탕", async () => {
    await render(<SlotChip label="7:00" selected onPress={() => undefined} />);
    expect(screen.getByRole("radio", { name: "7:00" })).toBeChecked();
    expect(screen.getByRole("radio")).toHaveStyle({ backgroundColor: color.ink, height: 44, borderRadius: 14 });
  });

  test("안 고르면 흰 바탕", async () => {
    await render(<SlotChip label="7:30" selected={false} onPress={() => undefined} />);
    expect(screen.getByRole("radio", { name: "7:30" })).not.toBeChecked();
    expect(screen.getByRole("radio")).toHaveStyle({ backgroundColor: color.bg });
  });

  test("누르면 콜백, 비활성이면 부르지 않는다", async () => {
    const onPress = jest.fn();
    const { rerender } = await render(<SlotChip label="8:00" selected={false} onPress={onPress} />);
    await userEvent.press(screen.getByRole("radio"));
    expect(onPress).toHaveBeenCalledTimes(1);
    await rerender(<SlotChip label="8:00" selected={false} disabled onPress={onPress} />);
    await userEvent.press(screen.getByRole("radio"));
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("radio")).toBeDisabled();
  });
});
