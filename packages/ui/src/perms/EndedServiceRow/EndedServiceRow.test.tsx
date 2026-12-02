import { render, screen, userEvent } from "@testing-library/react-native";
import { EndedServiceRow } from "./EndedServiceRow";

describe("EndedServiceRow", () => {
  test("글과 버튼, 누르면 onRenew", async () => {
    const onRenew = jest.fn();
    await render(<EndedServiceRow text="쇼핑 서비스, 끝남" renewLabel="다시 받기" onRenew={onRenew} />);
    expect(screen.getByText("쇼핑 서비스, 끝남")).toBeTruthy();
    await userEvent.press(screen.getByRole("button", { name: "다시 받기" }));
    expect(onRenew).toHaveBeenCalledTimes(1);
  });

  test("높이 32에 hitSlop으로 터치 영역 44 이상", async () => {
    await render(<EndedServiceRow text="가" renewLabel="다시 받기" onRenew={() => undefined} />);
    const button = screen.getByRole("button");
    expect(button).toHaveStyle({ minHeight: 32 });
    expect(32 + (button.props.hitSlop as number) * 2).toBeGreaterThanOrEqual(44);
  });
});
