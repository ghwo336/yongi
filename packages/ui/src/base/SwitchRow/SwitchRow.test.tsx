import { render, screen, userEvent } from "@testing-library/react-native";
import { SwitchRow } from "./SwitchRow";

describe("SwitchRow", () => {
  test("행 전체가 스위치 하나로 읽힌다", async () => {
    await render(<SwitchRow title="다녀왔을 때" desc="결과와 영수증" value onChange={() => undefined} />);
    expect(screen.getAllByRole("switch")).toHaveLength(1);
    expect(screen.getByRole("switch", { name: "다녀왔을 때, 결과와 영수증" })).toBeChecked();
  });

  test("누르면 반대 값을 알린다", async () => {
    const onChange = jest.fn();
    await render(<SwitchRow title="가" value={false} onChange={onChange} />);
    await userEvent.press(screen.getByRole("switch"));
    expect(onChange).toHaveBeenCalledWith(true);
  });

  test("비활성이면 알리지 않는다", async () => {
    const onChange = jest.fn();
    await render(<SwitchRow title="가" value onChange={onChange} disabled />);
    await userEvent.press(screen.getByRole("switch"));
    expect(onChange).not.toHaveBeenCalled();
  });
});
