import { fireEvent, render, screen } from "@testing-library/react-native";
import { color, fontSize } from "../../tokens";
import { AmountField, parseWonInput } from "./AmountField";

describe("parseWonInput", () => {
  test("숫자만 뽑아 bigint로", () => {
    expect(parseWonInput("50,000원")).toBe(50000n);
    expect(parseWonInput("")).toBeNull();
    expect(parseWonInput("원")).toBeNull();
    expect(parseWonInput("12345678901234567890")).toBe(12345678901234567890n);
  });
});

describe("AmountField", () => {
  test("값을 'N원' 모양으로 보여 주고 읽을 때도 N원", async () => {
    await render(<AmountField label="한 번에 쓸 돈" value={50000n} onChange={() => undefined} />);
    const input = screen.getByLabelText("한 번에 쓸 돈");
    expect(input).toHaveDisplayValue("50,000원");
    expect(input.props.accessibilityValue).toEqual({ text: "50,000원" });
    expect(input.props.keyboardType).toBe("number-pad");
  });

  test("값이 null이면 비어 있다", async () => {
    await render(<AmountField label="가" value={null} onChange={() => undefined} />);
    expect(screen.getByLabelText("가")).toHaveDisplayValue("");
  });

  test("입력하면 bigint로 알린다", async () => {
    const onChange = jest.fn();
    await render(<AmountField label="가" value={null} onChange={onChange} />);
    await fireEvent.changeText(screen.getByLabelText("가"), "150000");
    expect(onChange).toHaveBeenCalledWith(150000n);
    await fireEvent.changeText(screen.getByLabelText("가"), "");
    expect(onChange).toHaveBeenLastCalledWith(null);
  });

  test("큰 밑줄형은 라벨을 그리지 않고 34 글자, 라벨은 접근성으로", async () => {
    await render(<AmountField label="받을 금액" value={50000n} onChange={() => undefined} variant="hero" />);
    expect(screen.queryByText("받을 금액")).toBeNull();
    expect(screen.getByLabelText("받을 금액")).toHaveStyle({ fontSize: fontSize.display34, borderBottomColor: color.ink });
  });

  test("오류 모양", async () => {
    await render(<AmountField label="가" value={1n} onChange={() => undefined} error="안 돼요" />);
    expect(screen.getByLabelText("가")).toHaveStyle({ borderColor: color.danger });
    expect(screen.getByText("안 돼요")).toBeTruthy();
  });
});
