import { render, screen, userEvent } from "@testing-library/react-native";
import { color, radius } from "../../tokens";
import { RadioRow } from "./RadioRow";

describe("RadioRow", () => {
  test("눌림 덮개가 줄의 둥근 모서리 안쪽을 따른다 (DR-91)", async () => {
    await render(<RadioRow label="한 번에 5만 원" selected={false} onPress={() => undefined} />);
    expect(screen.getByTestId("press-overlay")).toHaveStyle({ borderTopLeftRadius: radius.field - 1.5, borderTopRightRadius: radius.field - 1.5, borderBottomLeftRadius: radius.field - 1.5, borderBottomRightRadius: radius.field - 1.5 });
  });

  test("라디오로 읽히고 고른 상태가 보인다", async () => {
    await render(<RadioRow label="설명과 달라요" selected onPress={() => undefined} />);
    expect(screen.getByRole("radio", { name: "설명과 달라요" })).toBeChecked();
    expect(screen.getByTestId("radio-dot")).toBeTruthy();
    expect(screen.getByRole("radio")).toHaveStyle({ borderColor: color.ink });
  });

  test("안 고르면 점이 없다", async () => {
    await render(<RadioRow label="고장 났어요" selected={false} onPress={() => undefined} />);
    expect(screen.queryByTestId("radio-dot")).toBeNull();
    expect(screen.getByRole("radio")).not.toBeChecked();
  });

  test("누르면 콜백, 비활성이면 부르지 않는다", async () => {
    const onPress = jest.fn();
    await render(<RadioRow label="가" selected={false} onPress={onPress} />);
    await userEvent.press(screen.getByRole("radio"));
    expect(onPress).toHaveBeenCalledTimes(1);
    await render(<RadioRow label="나" selected={false} onPress={onPress} disabled />);
    await userEvent.press(screen.getByRole("radio"));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});
