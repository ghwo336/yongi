import { fontFamilyFor } from "../../Text";
import { render, screen } from "@testing-library/react-native";
import { color } from "../../tokens";
import { YongiChip } from "./YongiChip";

describe("YongiChip", () => {
  test("한마디를 회색 13, 600으로 읽는다", async () => {
    await render(<YongiChip text="한 번만 하면 돼용" species="flower" />);
    expect(screen.getByText("한 번만 하면 돼용")).toHaveStyle({ color: color.muted, fontSize: 13, fontFamily: fontFamilyFor("600")});
  });
});
