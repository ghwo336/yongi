import { render, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import { PressableRow } from "../../press";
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
    expect(group).toHaveStyle({ backgroundColor: color.surface, borderRadius: radius.card, overflow: "hidden" });
    expect(group.props.accessibilityRole).toBe("list");
  });

  test("나눔 줄은 안쪽 16에서 시작해 16에서 끝난다 (DR-96)", async () => {
    await render(
      <ListGroup>
        <Text>가</Text>
        <Text>나</Text>
      </ListGroup>,
    );
    expect(screen.getByTestId("list-group")).toHaveStyle({ paddingHorizontal: 16 });
    expect(screen.getByTestId("list-group-separator")).toHaveStyle({ height: 1, backgroundColor: color.line });
    expect(screen.getByTestId("list-group-separator")).not.toHaveStyle({ marginHorizontal: 16 });
  });

  describe("눌림 덮개 모서리 (DR-92)", () => {
    const rows = (count: number) => (
      <ListGroup>
        {Array.from({ length: count }, (_, index) => (
          <PressableRow key={index} testID={"row" + String(index)} onPress={() => undefined}>
            <Text>줄</Text>
          </PressableRow>
        ))}
      </ListGroup>
    );
    const overlay = (index: number) => screen.getAllByTestId("press-overlay")[index];

    test("첫 줄은 위 두 모서리, 끝 줄은 아래 두 모서리가 묶음 모서리, 가운데는 네모", async () => {
      await render(rows(3));
      expect(overlay(0)).toHaveStyle({ borderTopLeftRadius: radius.card, borderTopRightRadius: radius.card, borderBottomLeftRadius: 0, borderBottomRightRadius: 0 });
      expect(overlay(1)).toHaveStyle({ borderTopLeftRadius: 0, borderBottomLeftRadius: 0 });
      expect(overlay(2)).toHaveStyle({ borderTopLeftRadius: 0, borderBottomLeftRadius: radius.card, borderBottomRightRadius: radius.card });
    });

    test("한 줄뿐이면 네 모서리 모두", async () => {
      await render(rows(1));
      expect(overlay(0)).toHaveStyle({ borderTopLeftRadius: radius.card, borderBottomRightRadius: radius.card });
    });
  });
});
