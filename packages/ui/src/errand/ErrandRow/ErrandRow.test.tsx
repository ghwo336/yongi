import { render, screen, userEvent } from "@testing-library/react-native";
import { color } from "../../tokens";
import { ErrandRow } from "./ErrandRow";

const base = { icon: "order" as const, title: "점심, 김밥 외 1개", sub: "주문 서비스", amount: "9,500원", status: { label: "다녀옴", tone: "muted" as const } };

describe("ErrandRow", () => {
  test("누르면 콜백, 이름 금액 상태로 읽힌다", async () => {
    const onPress = jest.fn();
    await render(<ErrandRow {...base} onPress={onPress} />);
    await userEvent.press(screen.getByRole("button", { name: "점심, 김밥 외 1개, 9,500원, 다녀옴" }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  test("못 감: 금액 취소선과 회색, 상태는 danger", async () => {
    await render(<ErrandRow {...base} struck status={{ label: "못 감", tone: "danger" }} onPress={jest.fn()} />);
    expect(screen.getByText("9,500원")).toHaveStyle({ textDecorationLine: "line-through", color: color.muted });
    expect(screen.getByText("못 감")).toHaveStyle({ color: color.danger });
  });

  test("하는 중: 금액이 없으면 금액을 그리지 않는다", async () => {
    await render(<ErrandRow {...base} amount={undefined} status={{ label: "하는 중", tone: "accent" }} onPress={jest.fn()} />);
    expect(screen.queryByText("9,500원")).toBeNull();
    expect(screen.getByRole("button", { name: "점심, 김밥 외 1개, 하는 중" })).toBeTruthy();
  });
});
