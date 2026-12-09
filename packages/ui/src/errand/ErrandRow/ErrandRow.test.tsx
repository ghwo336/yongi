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

  test("환불됨 꼬리표 (DR-72): 12/600 good, goodTint 바탕, 모서리 8, 금액은 muted 취소선, 읽기에 포함", async () => {
    await render(<ErrandRow icon="order" title="김밥 두 줄" sub="s" amount="9,000원" amountTag="환불됨" status={{ label: "취소됨", tone: "muted" }} onPress={() => undefined} />);
    expect(screen.getByTestId("errand-amount-tag")).toHaveStyle({ fontSize: 12, color: color.good, backgroundColor: color.goodTint, borderRadius: 8 });
    expect(screen.getByText("9,000원")).toHaveStyle({ color: color.muted, textDecorationLine: "line-through" });
    expect(screen.getByRole("button", { name: "김밥 두 줄, 9,000원, 환불됨" })).toBeTruthy();
    expect(screen.queryByText("취소됨")).toBeNull(); // DR-100: 환불됨이면 취소됨은 뺀다
  });

  test("돈이 나가지 않고 취소만 됐으면 금액 없이 muted 취소됨 하나 (DR-100)", async () => {
    await render(<ErrandRow icon="order" title="김밥 두 줄" sub="s" status={{ label: "취소됨", tone: "muted" }} onPress={() => undefined} />);
    expect(screen.getAllByText("취소됨")).toHaveLength(1);
    expect(screen.queryByTestId("errand-amount-tag")).toBeNull();
    expect(screen.getByRole("button", { name: "김밥 두 줄, 취소됨" })).toBeTruthy();
  });
});
