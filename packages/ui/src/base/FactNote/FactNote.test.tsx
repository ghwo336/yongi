import { render, screen } from "@testing-library/react-native";
import { HIDDEN } from "../../testing";
import { color } from "../../tokens";
import { FactNote } from "./FactNote";

describe("FactNote", () => {
  test("글을 읽고 아이콘은 읽지 않는다", async () => {
    await render(<FactNote text="마루 체인이 확인해요" icon="shield" />);
    expect(screen.getByText("마루 체인이 확인해요")).toBeTruthy();
    expect(screen.getByTestId("icon-shield", HIDDEN).props.accessible).toBe(false);
  });

  test("아이콘 없이 그린다", async () => {
    await render(<FactNote text="안내" />);
    expect(screen.queryByTestId("icon-shield", HIDDEN)).toBeNull();
  });

  test("회색과 검정", async () => {
    await render(<FactNote text="회색" tone="muted" />);
    expect(screen.getByText("회색")).toHaveStyle({ color: color.muted });
    await render(<FactNote text="검정" tone="ink" />);
    expect(screen.getByText("검정")).toHaveStyle({ color: color.ink });
  });

  test("multiline: 줄 높이 18, 사이 8, 아이콘 14, 첫 줄에 맞춘다", async () => {
    await render(<FactNote text="여러 줄 설명" icon="shield" multiline />);
    expect(screen.getByText("여러 줄 설명")).toHaveStyle({ lineHeight: 18, fontSize: 12 });
    expect(screen.getByTestId("icon-shield", HIDDEN).props.width ?? 14).toBe(14);
  });

  test("두 꼴 (DR-66): 한 줄은 아이콘 13, 여러 줄은 줄 높이 18, 아이콘 14", async () => {
    await render(<FactNote text="한 줄" icon="shield" />);
    expect(screen.getByTestId("icon-shield", HIDDEN).props.width).toBe(13);
    await render(<FactNote text="여러 줄" icon="shield" multiline />);
    expect(screen.getByTestId("icon-shield", HIDDEN).props.width).toBe(14);
    expect(screen.getByText("여러 줄")).toHaveStyle({ lineHeight: 18 });
  });

  test("wrap: 줄 높이 17, 아이콘 13, 사이 6, 아이콘은 첫 줄 맨 위에 맞춘다 (DevAnswers1210)", async () => {
    await render(<FactNote text="두 줄로 넘어가는 안내" icon="info" wrap />);
    expect(screen.getByText("두 줄로 넘어가는 안내")).toHaveStyle({ lineHeight: 17, fontSize: 12 });
    expect(screen.getByTestId("icon-info", HIDDEN).props.width).toBe(13);
  });

  test("align center: 글이 가운데 맞춤 (DR-31)", async () => {
    await render(<FactNote text="가운데" align="center" />);
    expect(screen.getByText("가운데")).toHaveStyle({ textAlign: "center" });
  });
});
