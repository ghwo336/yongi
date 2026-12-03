import { render, screen } from "@testing-library/react-native";
import { color } from "../../tokens";
import { TxRow } from "./TxRow";

describe("TxRow", () => {
  test("나감은 ink 색", async () => {
    await render(<TxRow title="강남 화로 보증금" at="오늘 오후 5:24" amount="-20,000원" direction="out" />);
    expect(screen.getByText("-20,000원")).toHaveStyle({ color: color.ink });
    expect(screen.getByLabelText("강남 화로 보증금, 오늘 오후 5:24, -20,000원")).toBeTruthy();
  });

  test("들어옴은 good 색", async () => {
    await render(<TxRow title="채우기" at="오늘 오후 5:10" amount="+50,000원" direction="in" />);
    expect(screen.getByText("+50,000원")).toHaveStyle({ color: color.good });
  });

  test("방향 낱말을 받으면 금액 뒤에 나감, 들어옴이 읽힌다", async () => {
    const words = { in: "들어옴", out: "나감" };
    await render(<TxRow title="강남 화로 보증금" at="오늘 오후 5:24" amount="-20,000원" direction="out" directionLabels={words} />);
    expect(screen.getByLabelText("강남 화로 보증금, 오늘 오후 5:24, -20,000원 나감")).toBeTruthy();
    await render(<TxRow title="채우기" at="오늘 오후 5:10" amount="+50,000원" direction="in" directionLabels={words} />);
    expect(screen.getByLabelText("채우기, 오늘 오후 5:10, +50,000원 들어옴")).toBeTruthy();
  });
});
