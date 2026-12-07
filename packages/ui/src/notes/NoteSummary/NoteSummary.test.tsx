import { fontFamilyFor } from "../../Text";
import { render, screen } from "@testing-library/react-native";
import { color } from "../../tokens";
import { NoteSummary } from "./NoteSummary";

describe("NoteSummary", () => {
  test("머리, 본문, 날짜를 순서대로 그리고 판 모양은 surface, 모서리 20, 안쪽 16", async () => {
    await render(<NoteSummary species="flower" title="꽃용이가 아는 호재님" text="판교로 출근해요." meta="12월 7일에 고침" />);
    expect(screen.getByTestId("note-summary")).toHaveStyle({ backgroundColor: color.surface, borderRadius: 20, padding: 16, gap: 8 });
    expect(screen.getByText("꽃용이가 아는 호재님")).toHaveStyle({ fontSize: 13, fontFamily: fontFamilyFor("600"), color: color.muted });
    expect(screen.getByText("판교로 출근해요.")).toHaveStyle({ fontSize: 15, lineHeight: 23 });
    expect(screen.getByText("12월 7일에 고침")).toHaveStyle({ fontSize: 12, color: color.muted });
    expect(screen.getByTestId("yongi-avatar", { includeHiddenElements: true })).toBeTruthy();
  });

  test("긴 글(300자)도 잘리지 않는다", async () => {
    const long = "가".repeat(300);
    await render(<NoteSummary species="flower" title="제목" text={long} meta="날짜" />);
    expect(screen.getByText(long).props.numberOfLines).toBeUndefined();
  });
});
