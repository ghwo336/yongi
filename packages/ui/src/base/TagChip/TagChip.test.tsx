import { render, screen } from "@testing-library/react-native";
import { color } from "../../tokens";
import { TagChip } from "./TagChip";

describe("TagChip", () => {
  test("글을 읽는다 (높이 26 회색 알약)", async () => {
    await render(<TagChip label="케이스 포함" />);
    expect(screen.getByText("케이스 포함")).toBeTruthy();
    expect(screen.getByTestId("tag-chip")).toHaveStyle({ height: 26, backgroundColor: color.surface });
  });
});
