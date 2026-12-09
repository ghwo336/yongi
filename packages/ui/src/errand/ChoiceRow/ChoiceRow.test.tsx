import { render, screen, userEvent } from "@testing-library/react-native";
import { color } from "../../tokens";
import { ChoiceRow } from "./ChoiceRow";

describe("ChoiceRow", () => {
  test("라디오로 읽히고 이름, 값, 아래 글이 한 라벨이다. 고르면 ink 바탕과 점", async () => {
    await render(<ChoiceRow label="일반실" price="59,800원" note="자리 많음" selected onPress={() => undefined} />);
    expect(screen.getByRole("radio", { name: "일반실, 59,800원, 자리 많음" })).toBeChecked();
    expect(screen.getByTestId("choice-dot")).toBeTruthy();
    expect(screen.getByRole("radio")).toHaveStyle({ backgroundColor: color.ink });
  });

  test("안 고르면 점이 없고 흰 바탕", async () => {
    await render(<ChoiceRow label="특실" price="83,700원" selected={false} onPress={() => undefined} />);
    expect(screen.queryByTestId("choice-dot")).toBeNull();
    expect(screen.getByRole("radio", { name: "특실, 83,700원" })).not.toBeChecked();
    expect(screen.getByRole("radio")).toHaveStyle({ backgroundColor: color.bg });
  });

  test("누르면 콜백", async () => {
    const onPress = jest.fn();
    await render(<ChoiceRow label="가" price="1원" selected={false} onPress={onPress} />);
    await userEvent.press(screen.getByRole("radio"));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  test("비활성이면 콜백을 부르지 않는다", async () => {
    const onPress = jest.fn();
    await render(<ChoiceRow label="나" price="2원" note="매진" selected={false} onPress={onPress} disabled />);
    await userEvent.press(screen.getByRole("radio"));
    expect(onPress).not.toHaveBeenCalled();
    expect(screen.getByRole("radio")).toBeDisabled();
  });

  test("매진이면 값 자리가 매진, 글과 동그라미가 chevron 색, 누름 없음, 읽기는 고를 수 없음", async () => {
    const onPress = jest.fn();
    await render(<ChoiceRow label="특실" price="83,700원" note="매진" selected={false} soldOut={{ value: "매진", hint: "고를 수 없음" }} onPress={onPress} />);
    const row = screen.getByRole("radio", { name: "특실, 매진, 고를 수 없음" });
    expect(row).toBeDisabled();
    expect(screen.getByText("매진")).toHaveStyle({ color: color.chevron });
    expect(screen.getByText("특실")).toHaveStyle({ color: color.chevron });
    expect(screen.queryByText("83,700원")).toBeNull();
    await userEvent.press(row);
    expect(onPress).not.toHaveBeenCalled();
  });
});
