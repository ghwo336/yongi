import { render, screen, userEvent } from "@testing-library/react-native";
import { HIDDEN } from "../../testing";
import { species } from "../../tokens";
import { ShareToggle } from "./ShareToggle";

describe("ShareToggle", () => {
  test("체크 상자로 읽히고 켬은 체크와 종 색", async () => {
    await render(<ShareToggle label="예약번호" value onChange={() => undefined} />);
    expect(screen.getByRole("checkbox", { name: "예약번호" })).toBeChecked();
    expect(screen.getByTestId("share-box")).toHaveStyle({ backgroundColor: species.flower.accent });
    expect(screen.getByTestId("icon-check", HIDDEN)).toBeTruthy();
    expect(screen.getByTestId("icon-check", HIDDEN).props.width).toBe(15);
    expect(screen.getByTestId("share-box")).toHaveStyle({ width: 24, height: 24, borderRadius: 7 });
  });

  test("끔은 체크가 없다", async () => {
    await render(<ShareToggle label="이름" value={false} onChange={() => undefined} />);
    expect(screen.getByRole("checkbox")).not.toBeChecked();
    expect(screen.queryByTestId("icon-check", HIDDEN)).toBeNull();
  });

  test("행 전체를 누르면 반대 값을 알린다, 터치 영역 44", async () => {
    const onChange = jest.fn();
    await render(<ShareToggle label="이름" value={false} onChange={onChange} />);
    const row = screen.getByRole("checkbox");
    await userEvent.press(screen.getByText("이름"));
    expect(onChange).toHaveBeenCalledWith(true);
    const slop = row.props.hitSlop as { top: number; bottom: number };
    expect(28 + slop.top + slop.bottom).toBeGreaterThanOrEqual(44);
  });
});
