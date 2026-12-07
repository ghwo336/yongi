import { render, screen } from "@testing-library/react-native";
import { fontFamilyFor } from "../../Text";
import { color, fontSize, lineHeight } from "../../tokens";
import { ScreenTitle } from "./ScreenTitle";

describe("ScreenTitle", () => {
  test("기본은 title1: 26, 700, 줄 높이 34, 자간 -0.4", async () => {
    await render(<ScreenTitle title="제목" description="설명" />);
    expect(screen.getByRole("header")).toHaveStyle({ fontSize: fontSize.title1, lineHeight: lineHeight.titleMax, letterSpacing: -0.4, fontFamily: fontFamilyFor("700") });
  });

  test("title2는 24 / 32 / -0.3, title3는 22 / 30", async () => {
    await render(<ScreenTitle title="가" size="title2" />);
    expect(screen.getByRole("header")).toHaveStyle({ fontSize: fontSize.title2, lineHeight: lineHeight.titleMin, letterSpacing: -0.3 });
    await render(<ScreenTitle title="나" size="title3" />);
    expect(screen.getByText("나")).toHaveStyle({ fontSize: fontSize.title3, lineHeight: 30 });
  });

  test("설명은 15 / 23 회색, 줄 높이를 바꿀 수 있다", async () => {
    await render(<ScreenTitle title="제목" description="설명" />);
    expect(screen.getByText("설명")).toHaveStyle({ fontSize: fontSize.body, lineHeight: 23, color: color.muted });
    await render(<ScreenTitle title="제목2" description="설명2" descriptionLineHeight={22} />);
    expect(screen.getByText("설명2")).toHaveStyle({ lineHeight: 22 });
  });

  test("설명이 없으면 그리지 않는다", async () => {
    await render(<ScreenTitle title="제목" />);
    expect(screen.queryByText("설명")).toBeNull();
  });

  test("가운데 맞춤", async () => {
    await render(<ScreenTitle title="제목" description="설명" center />);
    expect(screen.getByRole("header")).toHaveStyle({ textAlign: "center" });
    expect(screen.getByText("설명")).toHaveStyle({ textAlign: "center" });
  });
});
