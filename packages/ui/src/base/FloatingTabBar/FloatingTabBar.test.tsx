import { act, render, screen, userEvent } from "@testing-library/react-native";
import { Keyboard } from "react-native";
import { color, size } from "../../tokens";
import { FloatingTabBar } from "./FloatingTabBar";

const labels = { chat: "대화", errands: "심부름 내역", peers: "용이끼리", perms: "내 권한", me: "나" };

describe("FloatingTabBar", () => {
  test("탭 다섯 개, 지금 탭만 선택으로 읽힌다", async () => {
    await render(<FloatingTabBar active="errands" onSelect={() => undefined} labels={labels} />);
    expect(screen.getAllByRole("tab")).toHaveLength(5);
    expect(screen.getByRole("tab", { name: "심부름 내역" })).toBeSelected();
    expect(screen.getByRole("tab", { name: "대화" })).not.toBeSelected();
  });

  test("지금 탭은 검정 알약, 칸은 48 x 44", async () => {
    await render(<FloatingTabBar active="chat" onSelect={() => undefined} labels={labels} />);
    expect(screen.getByTestId("tab-chat")).toHaveStyle({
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

  test("순서는 대화, 심부름, 용이끼리, 권한, 나", async () => {
    await render(<FloatingTabBar active="chat" onSelect={() => undefined} labels={labels} />);
    expect(screen.getAllByRole("tab").map((tab) => tab.props.accessibilityLabel)).toEqual(["대화", "심부름 내역", "용이끼리", "내 권한", "나"]);
  });

  test("positionLabel을 주면 iOS는 칸마다 자리를 접근성 값으로 읽는다 (5개 중 n번째)", async () => {
    await render(<FloatingTabBar active="errands" onSelect={() => undefined} labels={labels} positionLabel={(n, total) => String(total) + "개 중 " + String(n) + "번째"} />);
    const values = screen.getAllByRole("tab").map((tab) => tab.props.accessibilityValue?.text);
    expect(values).toEqual(["5개 중 1번째", "5개 중 2번째", "5개 중 3번째", "5개 중 4번째", "5개 중 5번째"]);
  });

  test("positionLabel이 없으면 칸에 자리 글이 없다", async () => {
    await render(<FloatingTabBar active="chat" onSelect={() => undefined} labels={labels} />);
    expect(screen.getAllByRole("tab").every((tab) => tab.props.accessibilityValue?.text === undefined)).toBe(true);
  });

  test("점은 badge 칸에만 있고 그 칸을 확인할 것 있음으로 읽는다", async () => {
    await render(<FloatingTabBar active="chat" onSelect={() => undefined} labels={labels} badge="peers" badgeLabel="용이끼리, 확인할 것 있음" />);
    expect(screen.getAllByTestId("tab-badge")).toHaveLength(1);
    expect(screen.getByRole("tab", { name: "용이끼리, 확인할 것 있음" })).toBeTruthy();
    expect(screen.getByTestId("tab-badge")).toHaveStyle({ width: 12, height: 12, borderColor: color.bg });
  });

  test("켜진 칸의 점 테두리는 ink", async () => {
    await render(<FloatingTabBar active="peers" onSelect={() => undefined} labels={labels} badge="peers" />);
    expect(screen.getByTestId("tab-badge")).toHaveStyle({ borderColor: color.ink });
  });

  test("점이 없으면 그리지 않는다", async () => {
    await render(<FloatingTabBar active="peers" onSelect={() => undefined} labels={labels} />);
    expect(screen.queryByTestId("tab-badge")).toBeNull();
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
