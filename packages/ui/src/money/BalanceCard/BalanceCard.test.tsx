import { render, screen, userEvent } from "@testing-library/react-native";
import { color, radius } from "../../tokens";
import { BalanceCard } from "./BalanceCard";

const base = {
  label: "내 파우치 지갑",
  amount: "54,000원",
  address: "0x9c2e…41ab",
  topUpLabel: "채우기",
  copyLabel: "주소 복사",
  copiedLabel: "복사했어요",
};

describe("BalanceCard", () => {
  test("카드 모양과 값", async () => {
    await render(<BalanceCard {...base} onTopUp={jest.fn()} onCopy={jest.fn()} />);
    expect(screen.getByTestId("balance-card")).toHaveStyle({ backgroundColor: color.surface, borderRadius: radius.notice });
    expect(screen.getByText("54,000원")).toBeTruthy();
    expect(screen.getByText("내 파우치 지갑")).toBeTruthy();
  });

  test("버튼 둘이 각자 콜백을 부른다", async () => {
    const onTopUp = jest.fn();
    const onCopy = jest.fn();
    await render(<BalanceCard {...base} onTopUp={onTopUp} onCopy={onCopy} />);
    await userEvent.press(screen.getByRole("button", { name: "채우기" }));
    await userEvent.press(screen.getByRole("button", { name: "주소 복사" }));
    expect(onTopUp).toHaveBeenCalledTimes(1);
    expect(onCopy).toHaveBeenCalledTimes(1);
  });

  test("copied면 복사 버튼 글이 바뀐다", async () => {
    await render(<BalanceCard {...base} copied onTopUp={jest.fn()} onCopy={jest.fn()} />);
    expect(screen.getByRole("button", { name: "복사했어요" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "주소 복사" })).toBeNull();
  });

  test("주소는 접근성에서 읽지 않는다", async () => {
    await render(<BalanceCard {...base} onTopUp={jest.fn()} onCopy={jest.fn()} />);
    expect(screen.queryByText("0x9c2e…41ab")).toBeNull();
    expect(screen.getByText("0x9c2e…41ab", { includeHiddenElements: true })).toBeTruthy();
  });
});
