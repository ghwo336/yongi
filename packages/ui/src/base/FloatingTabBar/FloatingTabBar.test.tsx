import { act, render, screen, userEvent } from "@testing-library/react-native";
import { Keyboard } from "react-native";
import { color, size } from "../../tokens";
import { FloatingTabBar } from "./FloatingTabBar";

const labels = { chat: "대화", errands: "심부름 내역", perms: "내 권한", me: "나" };

describe("FloatingTabBar", () => {
  test("탭 네 개, 지금 탭만 선택으로 읽힌다", async () => {
    await render(<FloatingTabBar active="errands" onSelect={() => undefined} labels={labels} />);
    expect(screen.getAllByRole("tab")).toHaveLength(4);
    expect(screen.getByRole("tab", { name: "심부름 내역" })).toBeSelected();
    expect(screen.getByRole("tab", { name: "대화" })).not.toBeSelected();
  });

  test("지금 탭은 검정 알약, 칸은 48 x 44", async () => {
    await render(<FloatingTabBar active="chat" onSelect={() => undefined} labels={labels} />);
    expect(screen.getByRole("tab", { name: "대화" })).toHaveStyle({
      backgroundColor: color.ink,
      width: size.tabItem[0],
      height: size.tabItem[1],
    });
  });

  test("누르면 탭 이름을 알린다", async () => {
    const onSelect = jest.fn();
    await render(<FloatingTabBar active="chat" onSelect={onSelect} labels={labels} />);
    await userEvent.press(screen.getByRole("tab", { name: "내 권한" }));
    expect(onSelect).toHaveBeenCalledWith("perms");
  });

  test("키보드가 올라오면 숨기고 내려가면 다시 보인다", async () => {
    const handlers: Record<string, () => void> = {};
    const spy = jest.spyOn(Keyboard, "addListener").mockImplementation(((event: string, handler: () => void) => {
      handlers[event] = handler;
      return { remove: () => undefined };
    }) as never);
    await render(<FloatingTabBar active="chat" onSelect={() => undefined} labels={labels} />);
    await act(async () => handlers["keyboardWillShow"]?.());
    expect(screen.queryByTestId("floating-tab-bar")).toBeNull();
    await act(async () => handlers["keyboardWillHide"]?.());
    expect(screen.getByTestId("floating-tab-bar")).toBeTruthy();
    spy.mockRestore();
  });
});
