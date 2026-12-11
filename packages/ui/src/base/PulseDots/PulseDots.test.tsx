import { render, screen } from "@testing-library/react-native";
import { HIDDEN } from "../../testing";
import { color } from "../../tokens";
import { PulseDots } from "./PulseDots";

describe("PulseDots", () => {
  test("count만큼 점을 그린다", async () => {
    await render(<PulseDots size={8} count={3} tone="accent" />);
    expect(screen.getAllByTestId("pulse-dot", HIDDEN)).toHaveLength(3);
  });

  test("점 하나", async () => {
    await render(<PulseDots size={6} count={1} tone="accent" />);
    expect(screen.getAllByTestId("pulse-dot", HIDDEN)).toHaveLength(1);
  });

  test("정지 상태도 그려진다", async () => {
    await render(<PulseDots size={4} count={3} tone="muted" animate={false} />);
    expect(screen.getAllByTestId("pulse-dot", HIDDEN)).toHaveLength(3);
  });

  test("inverse는 흰 점 (DR-113)", async () => {
    await render(<PulseDots size={8} count={3} tone="inverse" />);
    for (const dot of screen.getAllByTestId("pulse-dot", HIDDEN)) expect(dot).toHaveStyle({ backgroundColor: color.bg });
  });

  test("장식이라 접근성에서 숨긴다", async () => {
    await render(<PulseDots size={8} count={3} tone="accent" />);
    expect(screen.getByTestId("pulse-dots", HIDDEN).props.importantForAccessibility).toBe("no-hide-descendants");
  });
});
