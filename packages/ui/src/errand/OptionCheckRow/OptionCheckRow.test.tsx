import { render, screen, userEvent } from "@testing-library/react-native";
import { color } from "../../tokens";
import { OptionCheckRow } from "./OptionCheckRow";

describe("OptionCheckRow", () => {
  test("체크 상자로 읽히고 켜면 꽃색 바탕과 흰 체크, 읽기는 이름과 값", async () => {
    await render(<OptionCheckRow label="곱빼기" price="+1,000원" checked onPress={() => undefined} />);
    const row = screen.getByRole("checkbox", { name: "곱빼기, +1,000원" });
    expect(row).toBeChecked();
    expect(screen.getByTestId("icon-check", { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByTestId("option-check-box")).toHaveStyle({ width: 22, height: 22, borderRadius: 7 });
    expect(screen.getByText("+1,000원")).toHaveStyle({ color: color.muted });
  });

  test("끄면 체크가 없고 테두리 상자", async () => {
    await render(<OptionCheckRow label="계란후라이" price="+1,000원" checked={false} onPress={() => undefined} />);
    expect(screen.getByRole("checkbox")).not.toBeChecked();
    expect(screen.queryByTestId("icon-check", { includeHiddenElements: true })).toBeNull();
    expect(screen.getByTestId("option-check-box")).toHaveStyle({ borderColor: color.switchOff, borderWidth: 1.6 });
  });

  test("누르면 콜백, 진행 중(disabled)이면 부르지 않는다", async () => {
    const onPress = jest.fn();
    const { rerender } = await render(<OptionCheckRow label="가" price="+1원" checked={false} onPress={onPress} />);
    await userEvent.press(screen.getByRole("checkbox"));
    expect(onPress).toHaveBeenCalledTimes(1);
    await rerender(<OptionCheckRow label="가" price="+1원" checked={false} onPress={onPress} disabled />);
    await userEvent.press(screen.getByRole("checkbox"));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  test("매진이면 값 자리가 매진, chevron 색, 누름 없음, 읽기는 고를 수 없음", async () => {
    const onPress = jest.fn();
    await render(<OptionCheckRow label="치즈" price="+1,000원" checked={false} soldOut={{ value: "매진", hint: "고를 수 없음" }} onPress={onPress} />);
    const row = screen.getByRole("checkbox", { name: "치즈, 매진, 고를 수 없음" });
    expect(row).toBeDisabled();
    expect(screen.getByText("매진")).toHaveStyle({ color: color.chevron });
    expect(screen.getByText("치즈")).toHaveStyle({ color: color.chevron });
    expect(screen.queryByText("+1,000원")).toBeNull();
    await userEvent.press(row);
    expect(onPress).not.toHaveBeenCalled();
  });

  test("마지막 줄은 나눔 줄이 없다", async () => {
    await render(<OptionCheckRow label="끝" price="+1원" checked={false} divider={false} onPress={() => undefined} />);
    expect(screen.getByRole("checkbox")).not.toHaveStyle({ borderBottomWidth: 1 });
  });
});
