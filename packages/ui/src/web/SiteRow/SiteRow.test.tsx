import { render, screen } from "@testing-library/react-native";
import { HIDDEN } from "../../testing";
import { color, radius } from "../../tokens";
import { SiteRow } from "./SiteRow";

describe("SiteRow", () => {
  test("본 것: 회색 바탕과 체크 원, 글 그대로 읽는다", async () => {
    await render(<SiteRow state="seen" label="letskorail.com 봤어요" />);
    expect(screen.getByTestId("site-row")).toHaveStyle({ backgroundColor: color.surface, borderRadius: radius.checkRow, paddingVertical: 9, paddingHorizontal: 12, gap: 10 });
    expect(screen.getByTestId("site-row-seen", HIDDEN)).toBeTruthy();
    expect(screen.getByLabelText("letskorail.com 봤어요")).toBeTruthy();
    expect(screen.getByText("letskorail.com 봤어요")).toHaveStyle({ fontSize: 13, lineHeight: 18, color: color.ink });
  });

  test("보는 중: 점선 테두리, 점 셋, 회색 글", async () => {
    await render(<SiteRow state="reading" label="srail.kr 보는 중" />);
    expect(screen.getByTestId("site-row")).toHaveStyle({ borderWidth: 1, borderStyle: "dashed", borderColor: color.dashed });
    expect(screen.getAllByTestId("pulse-dot", HIDDEN)).toHaveLength(3);
    expect(screen.getByText("srail.kr 보는 중")).toHaveStyle({ color: color.muted });
  });

  test("글은 한 줄이고 길면 말줄임", async () => {
    await render(<SiteRow state="seen" label={"a".repeat(120)} />);
    expect(screen.getByText("a".repeat(120)).props.numberOfLines).toBe(1);
  });
});
