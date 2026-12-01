import { render, screen, userEvent } from "@testing-library/react-native";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import { HIDDEN } from "../../testing";
import { size } from "../../tokens";
import { ChatHeader } from "./ChatHeader";

describe("ChatHeader", () => {
  test("메뉴 버튼은 menuLabel로 읽히고 누르면 onMenu, 터치 44", async () => {
    const onMenu = jest.fn();
    await render(<ChatHeader name="꽃용이" species="flower" menuLabel="메뉴" onMenu={onMenu} />);
    const menu = screen.getByRole("button", { name: "메뉴" });
    expect(menu).toHaveStyle({ width: size.touchMin, height: size.touchMin });
    await userEvent.press(menu);
    expect(onMenu).toHaveBeenCalledTimes(1);
  });

  test("테두리 원 용이 56과 이름 알약", async () => {
    await render(<ChatHeader name="꽃용이" species="flower" menuLabel="메뉴" />);
    expect(screen.getByTestId("yongi-avatar", HIDDEN)).toHaveStyle({ width: 56, height: 56 });
    expect(screen.getByText("꽃용이")).toBeTruthy();
  });

  test("위쪽 안전 영역을 채운다", async () => {
    await render(
      <SafeAreaInsetsContext.Provider value={{ top: 47, bottom: 0, left: 0, right: 0 }}>
        <ChatHeader name="꽃용이" species="flower" menuLabel="메뉴" />
      </SafeAreaInsetsContext.Provider>,
    );
    expect(screen.getByTestId("chat-header")).toHaveStyle({ paddingTop: 47 });
  });

  test("onMenu가 없으면 메뉴 버튼은 비활성", async () => {
    await render(<ChatHeader name="꽃용이" species="flower" menuLabel="메뉴" />);
    expect(screen.getByRole("button", { name: "메뉴" })).toBeDisabled();
  });
});
