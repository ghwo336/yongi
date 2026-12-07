import { render, screen, userEvent } from "@testing-library/react-native";
import { fontFamilyFor } from "../../Text";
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

  test("등급 줄: 12 / 600 회색 글, 알약 배지가 아니다", async () => {
    await render(<ServiceRow {...base} connected access="읽기와 쓰기" />);
    const access = screen.getByText("읽기와 쓰기");
    expect(access).toHaveStyle({ color: color.muted, fontSize: 12, fontFamily: fontFamilyFor("600"), marginTop: 1 });
    expect(access).not.toHaveStyle({ backgroundColor: color.surface });
    expect(screen.getByTestId("service-row")).toBeTruthy();
  });

  test("연결됨 행의 라벨에 등급이 들어간다", async () => {
    await render(<ServiceRow {...base} state="on" access="읽기만" onPress={() => undefined} />);
    expect(screen.getByRole("button", { name: "Gmail, 메일 정리, 읽기만, 연결됨" })).toBeTruthy();
  });

  test("만료: 같은 자리에 danger 글, 버튼은 다시 연결, 누르면 onConnect", async () => {
    const onConnect = jest.fn();
    await render(
      <ServiceRow
        {...base}
        state="expired"
        access="읽기와 쓰기"
        expiredLabel="연결이 만료됐어요"
        reconnectLabel="다시 연결"
        onConnect={onConnect}
      />,
    );
    expect(screen.getByText("연결이 만료됐어요")).toHaveStyle({ color: color.danger, fontSize: 12 });
    expect(screen.queryByText("읽기와 쓰기")).toBeNull();
    expect(screen.queryByText("연결됨")).toBeNull();
    await userEvent.press(screen.getByRole("button", { name: "Gmail, 연결이 만료됐어요, 다시 연결" }));
    expect(onConnect).toHaveBeenCalledTimes(1);
  });

  test("state가 connected보다 먼저다", async () => {
    await render(<ServiceRow {...base} connected state="off" />);
    expect(screen.getByRole("button", { name: "Gmail, 연결" })).toBeTruthy();
  });
});
