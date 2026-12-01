import { render, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import { color, radius } from "../../tokens";
import { Panel } from "./Panel";

describe("Panel", () => {
  test("회색 판", async () => {
    await render(
      <Panel tone="surface">
        <Text>안</Text>
      </Panel>,
    );
    expect(screen.getByTestId("panel")).toHaveStyle({ backgroundColor: color.surface, borderRadius: radius.panel });
    expect(screen.getByText("안")).toBeTruthy();
  });

  test("흰 판", async () => {
    await render(
      <Panel tone="white">
        <Text>안</Text>
      </Panel>,
    );
    expect(screen.getByTestId("panel")).toHaveStyle({ backgroundColor: color.bg, borderRadius: radius.cardInner });
  });
});
