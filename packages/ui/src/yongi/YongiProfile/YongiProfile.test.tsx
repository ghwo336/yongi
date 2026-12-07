import { fontFamilyFor } from "../../Text";
import { render, screen } from "@testing-library/react-native";
import { HIDDEN } from "../../testing";
import { color, species } from "../../tokens";
import { YongiProfile } from "./YongiProfile";

describe("YongiProfile", () => {
  test("이름이 header, 한 줄은 회색", async () => {
    await render(<YongiProfile species="flower" name="꽃용이" line="심부름 23번" />);
    expect(screen.getByRole("header")).toHaveTextContent("꽃용이");
    expect(screen.getByText("심부름 23번")).toHaveStyle({ color: color.muted });
    expect(screen.getByText("꽃용이")).toHaveStyle({ fontSize: 20, fontFamily: fontFamilyFor("700")});
  });

  test("종 색 연한 원 안에 용이", async () => {
    await render(<YongiProfile species="flower" name="가" line="나" />);
    expect(screen.getByTestId("yongi-avatar", HIDDEN)).toHaveStyle({ backgroundColor: species.flower.accentTint });
  });
});
