import { render, screen } from "@testing-library/react-native";
import { HIDDEN } from "../../testing";
import { color } from "../../tokens";
import { Divider } from "./Divider";

describe("Divider", () => {
  test("line 색 1 두께 줄", async () => {
    await render(<Divider />);
    expect(screen.getByTestId("divider", HIDDEN)).toHaveStyle({ height: 1, backgroundColor: color.line });
  });

  test("장식이라 읽히지 않는다", async () => {
    await render(<Divider inset={12} />);
    expect(screen.getByTestId("divider", HIDDEN).props.accessible).toBe(false);
  });
});
