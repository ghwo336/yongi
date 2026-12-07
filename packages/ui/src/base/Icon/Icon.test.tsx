import { render, screen } from "@testing-library/react-native";
import { HIDDEN } from "../../testing";
import { ICON_PATHS } from "./Icon.paths";
import { Icon } from "./Icon";

describe("Icon", () => {
  test("이름마다 그림이 있다", () => {
    expect(Object.keys(ICON_PATHS)).toHaveLength(51);
  });

  test("접근성에서 숨긴다 (장식)", async () => {
    await render(<Icon name="check" />);
    const node = screen.getByTestId("icon-check", HIDDEN);
    expect(node.props.accessible).toBe(false);
  });
});
