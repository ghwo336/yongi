import { render, screen } from "@testing-library/react-native";
import { StackedRow } from "./StackedRow";

describe("StackedRow", () => {
  test('"이름, 값"으로 읽힌다', async () => {
    await render(<StackedRow label="남는 것" value="결제 기록" />);
    expect(screen.getByLabelText("남는 것, 결제 기록")).toBeTruthy();
  });

  test("여러 줄 값도 그대로 보인다", async () => {
    await render(<StackedRow label="가" value={"첫 줄\n둘째 줄"} />);
    expect(screen.getByText("첫 줄\n둘째 줄")).toBeTruthy();
  });
});
