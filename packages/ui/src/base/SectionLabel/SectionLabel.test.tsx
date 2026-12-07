import { fontFamilyFor } from "../../Text";
import { render, screen } from "@testing-library/react-native";
import { color } from "../../tokens";
import { SectionLabel } from "./SectionLabel";

describe("SectionLabel", () => {
  test("제목으로 읽힌다", async () => {
    await render(<SectionLabel text="최근" />);
    expect(screen.getByRole("header")).toBeTruthy();
  });

  test("회색과 검정 600", async () => {
    await render(<SectionLabel text="가" tone="muted" />);
    expect(screen.getByText("가")).toHaveStyle({ color: color.muted });
    await render(<SectionLabel text="나" tone="ink" />);
    expect(screen.getByText("나")).toHaveStyle({ color: color.ink, fontFamily: fontFamilyFor("600")});
  });
});
