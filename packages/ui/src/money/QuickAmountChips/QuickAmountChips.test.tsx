import { render, screen, userEvent } from "@testing-library/react-native";
import { wonToAokrw } from "@yongi/shared";
import { color, size } from "../../tokens";
import { QuickAmountChips } from "./QuickAmountChips";

const items = [
  { label: "+1만", add: wonToAokrw(10000n) },
  { label: "+5만", add: wonToAokrw(50000n) },
];

describe("QuickAmountChips", () => {
  test("누르면 더할 값을 bigint로 준다", async () => {
    const onAdd = jest.fn();
    await render(<QuickAmountChips items={items} onAdd={onAdd} />);
    await userEvent.press(screen.getByRole("button", { name: "+5만" }));
    expect(onAdd).toHaveBeenCalledWith(wonToAokrw(50000n));
    expect(typeof onAdd.mock.calls[0]?.[0]).toBe("bigint");
  });

  test("알약마다 버튼이고 높이 44 이상", async () => {
    await render(<QuickAmountChips items={items} onAdd={jest.fn()} />);
    expect(screen.getAllByRole("button")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "+1만" })).toHaveStyle({ height: size.pillHeight, borderColor: color.line });
  });
});
