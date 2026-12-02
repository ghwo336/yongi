import { render, screen } from "@testing-library/react-native";
import { color, species } from "../../tokens";
import { UsageBar } from "./UsageBar";

describe("UsageBar", () => {
  test("글자 둘과 progressbar 값", async () => {
    await render(<UsageBar usedLabel="20,000원 씀" limitLabel="150,000원까지" ratio={0.13} />);
    expect(screen.getByText("20,000원 씀")).toBeTruthy();
    expect(screen.getByText("150,000원까지")).toBeTruthy();
    const bar = screen.getByRole("progressbar");
    expect(bar.props.accessibilityValue).toEqual({ min: 0, max: 100, now: 13 });
  });

  test("채움 폭은 ratio, 색은 accent, 바탕은 usageTrack", async () => {
    await render(<UsageBar usedLabel="a" limitLabel="b" ratio={0.5} />);
    expect(screen.getByTestId("usage-fill")).toHaveStyle({ width: "50%", backgroundColor: species.flower.accent });
  });

  test("100%도 꽃색 그대로, 범위 밖은 자른다", async () => {
    await render(<UsageBar usedLabel="a" limitLabel="b" ratio={1} />);
    expect(screen.getByTestId("usage-fill")).toHaveStyle({ width: "100%", backgroundColor: species.flower.accent });
    await render(<UsageBar usedLabel="a" limitLabel="b" ratio={2} />);
    expect(screen.getByTestId("usage-fill")).toHaveStyle({ width: "100%" });
    await render(<UsageBar usedLabel="a" limitLabel="b" ratio={-1} />);
    expect(screen.getByTestId("usage-fill")).toHaveStyle({ width: "0%" });
    expect(color.usageTrack).toBeTruthy();
  });
});
