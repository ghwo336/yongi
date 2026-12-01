import { render, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import { color, radius } from "../../tokens";
import { ListGroup } from "./ListGroup";

describe("ListGroup", () => {
  test("행 사이에만 줄을 긋는다", async () => {
    await render(
      <ListGroup>
        <Text>가</Text>
        <Text>나</Text>
        <Text>다</Text>
      </ListGroup>,
    );
    expect(screen.getAllByTestId("list-group-separator")).toHaveLength(2);
  });

  test("회색 둥근 카드, 목록으로 읽힌다", async () => {
    await render(
      <ListGroup>
        <Text>가</Text>
        <Text>나</Text>
      </ListGroup>,
    );
    const group = screen.getByTestId("list-group");
    expect(group).toHaveStyle({ backgroundColor: color.surface, borderRadius: radius.card });
    expect(group.props.accessibilityRole).toBe("list");
  });
});
