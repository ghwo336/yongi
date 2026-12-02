import { render, screen, userEvent } from "@testing-library/react-native";
import { color, radius } from "../../tokens";
import { HandoffBar } from "./HandoffBar";

describe("HandoffBar", () => {
  test("안내 글과 버튼, 누르면 콜백", async () => {
    const onPress = jest.fn();
    await render(<HandoffBar label="상담원이 본인을 찾으면" button="내가 받을래" onPress={onPress} />);
    expect(screen.getByText("상담원이 본인을 찾으면")).toBeTruthy();
    await userEvent.press(screen.getByRole("button", { name: "내가 받을래" }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  test("테두리 띠 모서리 16", async () => {
    await render(<HandoffBar label="가" button="나" onPress={() => undefined} />);
    expect(screen.getByTestId("handoff-bar")).toHaveStyle({ borderRadius: radius.handoff, borderColor: color.line });
  });

  test("버튼 36이라 hitSlop으로 터치 44", async () => {
    await render(<HandoffBar label="가" button="나" onPress={() => undefined} />);
    expect(36 + (screen.getByRole("button").props.hitSlop as number) * 2).toBeGreaterThanOrEqual(44);
  });

  test("진행 중과 비활성에서는 콜백이 없다", async () => {
    const onPress = jest.fn();
    await render(<HandoffBar label="가" button="나" onPress={onPress} busy />);
    await userEvent.press(screen.getByRole("button"));
    await render(<HandoffBar label="가" button="나" onPress={onPress} disabled />);
    await userEvent.press(screen.getByRole("button"));
    expect(onPress).not.toHaveBeenCalled();
  });
});
