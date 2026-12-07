import { render, screen, userEvent } from "@testing-library/react-native";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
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
});
