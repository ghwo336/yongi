import { render, screen } from "@testing-library/react-native";
import { HIDDEN } from "../../testing";
import { color } from "../../tokens";
import { ReceiptHeader } from "./ReceiptHeader";

describe("ReceiptHeader", () => {
  test("결제: 금액이 제목이고 ink 색, 방패가 연한 꽃색 원 안에", async () => {
    await render(<ReceiptHeader label="영수증" amount="20,000원" sub="강남 화로 보증금" />);
    expect(screen.getByRole("header")).toHaveTextContent("20,000원");
    expect(screen.getByText("20,000원")).toHaveStyle({ color: color.ink, fontSize: 30 });
    expect(screen.getByText("영수증")).toBeTruthy();
    expect(screen.getByText("강남 화로 보증금")).toBeTruthy();
    expect(screen.getByTestId("icon-shield", HIDDEN)).toBeTruthy();
  });

  test("환불: 금액이 good 색", async () => {
    await render(<ReceiptHeader kind="refund" label="환불" amount="+20,000원" sub="돌려받음" />);
    expect(screen.getByText("+20,000원")).toHaveStyle({ color: color.good });
  });
});
