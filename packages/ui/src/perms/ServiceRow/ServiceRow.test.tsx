import { render, screen, userEvent } from "@testing-library/react-native";
import { HIDDEN } from "../../testing";
import { color } from "../../tokens";
import { ServiceRow } from "./ServiceRow";

const base = { icon: "mail" as const, name: "Gmail", desc: "메일 정리", connectedLabel: "연결됨", connectLabel: "연결" };

describe("ServiceRow", () => {
  test("연결됨은 초록 글과 체크, 상태가 글로 읽힌다", async () => {
    await render(<ServiceRow {...base} connected onPress={() => undefined} />);
    expect(screen.getByText("연결됨")).toHaveStyle({ color: color.good });
    expect(screen.getByTestId("icon-check", HIDDEN)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Gmail, 메일 정리, 연결됨" })).toBeTruthy();
  });

  test("연결된 행을 누르면 onPress", async () => {
    const onPress = jest.fn();
    await render(<ServiceRow {...base} connected onPress={onPress} />);
    await userEvent.press(screen.getByRole("button"));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  test("안 됨은 연결 버튼, 누르면 onConnect, 터치 영역 44 이상", async () => {
    const onConnect = jest.fn();
    await render(<ServiceRow {...base} connected={false} onConnect={onConnect} />);
    const button = screen.getByRole("button", { name: "Gmail, 연결" });
    await userEvent.press(button);
    expect(onConnect).toHaveBeenCalledTimes(1);
    expect(34 + (button.props.hitSlop as number) * 2).toBeGreaterThanOrEqual(44);
  });

  test("연결 중에는 버튼이 눌리지 않는다", async () => {
    const onConnect = jest.fn();
    await render(<ServiceRow {...base} connected={false} onConnect={onConnect} busy />);
    await userEvent.press(screen.getByRole("button"));
    expect(onConnect).not.toHaveBeenCalled();
    expect(screen.getByRole("button")).toBeBusy();
  });
});
