import { render, screen, userEvent } from "@testing-library/react-native";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import { HIDDEN } from "../../testing";
import { size } from "../../tokens";
import { TopBar } from "./TopBar";

describe("TopBar", () => {
  test("뒤로 버튼은 backLabel로 읽히고 누르면 콜백, 터치 44", async () => {
    const onBack = jest.fn();
    await render(<TopBar onBack={onBack} backLabel="뒤로" />);
    const back = screen.getByRole("button", { name: "뒤로" });
    expect(back).toHaveStyle({ width: size.touchMin, height: size.touchMin });
    await userEvent.press(back);
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  test("onBack이 없으면 뒤로 버튼을 그리지 않고 머리 높이는 그대로", async () => {
    await render(<TopBar />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByTestId("top-bar")).toHaveStyle({ minHeight: size.touchMin });
  });

  test("제목이 있으면 제목으로 읽힌다", async () => {
    await render(<TopBar title="알림" />);
    expect(screen.getByRole("header")).toBeTruthy();
  });

  test("안전 영역 위쪽을 채운다", async () => {
    await render(
      <SafeAreaInsetsContext.Provider value={{ top: 47, bottom: 0, left: 0, right: 0 }}>
        <TopBar />
      </SafeAreaInsetsContext.Provider>,
    );
    expect(screen.getByTestId("top-bar")).toHaveStyle({ paddingTop: 47 });
  });

  test("backDisabled: 아이콘 투명도 0.4, 눌러도 부르지 않는다", async () => {
    const onBack = jest.fn();
    await render(<TopBar title="알림" onBack={onBack} backLabel="뒤로" backDisabled />);
    const back = screen.getByRole("button", { name: "뒤로" });
    expect(back).toHaveStyle({ opacity: 0.4 });
    expect(back).toBeDisabled();
    await userEvent.press(back);
    expect(onBack).not.toHaveBeenCalled();
  });

  test("글자 버튼 둘: 최소 폭 60, 높이 44, 누르면 콜백, 제목은 가운데", async () => {
    const onLeft = jest.fn();
    const onRight = jest.fn();
    await render(
      <TopBar title="고치기" leftAction={{ label: "그만", onPress: onLeft }} rightAction={{ label: "저장", onPress: onRight }} />,
    );
    const left = screen.getByRole("button", { name: "그만" });
    const right = screen.getByRole("button", { name: "저장" });
    expect(left).toHaveStyle({ minWidth: 60, height: 44 });
    expect(right).toHaveStyle({ minWidth: 60, height: 44 });
    expect(screen.getByRole("header")).toHaveStyle({ textAlign: "center" });
    await userEvent.press(left);
    await userEvent.press(right);
    expect(onLeft).toHaveBeenCalledTimes(1);
    expect(onRight).toHaveBeenCalledTimes(1);
  });

  test("leftAction이 있으면 뒤로 아이콘 대신 글자 버튼", async () => {
    await render(<TopBar onBack={() => undefined} backLabel="뒤로" leftAction={{ label: "그만", onPress: () => undefined }} />);
    expect(screen.queryByRole("button", { name: "뒤로" })).toBeNull();
    expect(screen.getByRole("button", { name: "그만" })).toBeTruthy();
  });

  test("rightAction busy, disabled: 글 모양이 달라지고 눌러도 부르지 않는다", async () => {
    const onPress = jest.fn();
    const { rerender } = await render(<TopBar rightAction={{ label: "저장", onPress, busy: true }} />);
    expect(screen.getByRole("button", { name: "저장" })).toBeDisabled();
    expect(screen.getByText("저장")).toHaveStyle({ opacity: 0.7 });
    expect(screen.getAllByTestId("pulse-dot", HIDDEN)).toHaveLength(3);
    await userEvent.press(screen.getByRole("button", { name: "저장" }));
    await rerender(<TopBar rightAction={{ label: "저장", onPress, disabled: true }} />);
    expect(screen.getByText("저장")).toHaveStyle({ color: "#A3A9B0" });
    expect(screen.queryByTestId("pulse-dots", HIDDEN)).toBeNull();
    expect(screen.getByRole("button", { name: "저장" })).toBeDisabled();
    await userEvent.press(screen.getByRole("button", { name: "저장" }));
    expect(onPress).not.toHaveBeenCalled();
  });
});
