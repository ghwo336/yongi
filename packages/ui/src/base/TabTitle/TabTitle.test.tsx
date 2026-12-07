import { fontFamilyFor } from "../../Text";
import { render, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import { fontSize, lineHeight } from "../../tokens";
import { TabTitle } from "./TabTitle";

describe("TabTitle", () => {
  test("제목으로 읽힌다 (26, 700)", async () => {
    await render(<TabTitle title="심부름" />);
    expect(screen.getByRole("header")).toHaveStyle({ fontSize: fontSize.title1, fontFamily: fontFamilyFor("700")});
  });

  test("오른쪽 자리를 그린다", async () => {
    await render(<TabTitle title="내 권한" right={<Text>모두 멈추기</Text>} />);
    expect(screen.getByText("모두 멈추기")).toBeTruthy();
  });

  test("줄 높이는 토큰 titleMax", async () => {
    await render(<TabTitle title="가" />);
    expect(screen.getByRole("header")).toHaveStyle({ lineHeight: lineHeight.titleMax });
  });
});
