import { render, screen } from "@testing-library/react-native";
import { HIDDEN } from "../../testing";
import { IconBox } from "./IconBox";

describe("IconBox", () => {
  test.each([36, 40, 44, 48] as const)("크기 %i", async (size) => {
    await render(<IconBox icon="calendar" size={size} />);
    expect(screen.getByTestId("icon-box", HIDDEN)).toHaveStyle({ width: size, height: size });
  });

  test("안에 아이콘을 그린다", async () => {
    await render(<IconBox icon="bell" tone="white" />);
    expect(screen.getByTestId("icon-bell", HIDDEN)).toBeTruthy();
  });

  test("장식이라 접근성에서 숨긴다", async () => {
    await render(<IconBox icon="bell" />);
    expect(screen.getByTestId("icon-box", HIDDEN).props.importantForAccessibility).toBe("no-hide-descendants");
  });
});
