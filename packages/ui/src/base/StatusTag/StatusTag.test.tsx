import { render, screen } from "@testing-library/react-native";
import { color, species } from "../../tokens";
import { StatusTag } from "./StatusTag";

describe("StatusTag", () => {
  test.each([
    ["muted", color.muted],
    ["danger", color.danger],
    ["accent", species.flower.accent],
  ] as const)("%s 색", async (tone, expected) => {
    await render(<StatusTag label="글" tone={tone} />);
    expect(screen.getByText("글")).toHaveStyle({ color: expected });
  });
});
