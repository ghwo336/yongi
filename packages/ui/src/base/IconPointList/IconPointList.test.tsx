import { fontFamilyFor } from "../../Text";
import { render, screen } from "@testing-library/react-native";
import { HIDDEN } from "../../testing";
import { color } from "../../tokens";
import { IconPointList } from "./IconPointList";

describe("IconPointList", () => {
  test("목록으로 읽히고 줄마다 글을 그린다", async () => {
    await render(
      <IconPointList
        items={[
          { icon: "idCard", text: "카카오로 인증해요" },
          { icon: "link", text: "결과만 남아요" },
        ]}
      />,
    );
    expect(screen.getByTestId("icon-point-list").props.accessibilityRole).toBe("list");
    expect(screen.getAllByTestId("icon-point-row")).toHaveLength(2);
    expect(screen.getByTestId("icon-idCard", HIDDEN)).toBeTruthy();
  });

  test("줄 사이 선은 마지막 줄 빼고", async () => {
    await render(
      <IconPointList panel divided items={[{ icon: "check", text: "가" }, { icon: "check", text: "나" }, { icon: "check", text: "다" }]} />,
    );
    const rows = screen.getAllByTestId("icon-point-row");
    expect(rows[0]).toHaveStyle({ borderBottomWidth: 1 });
    expect(rows[2]).not.toHaveStyle({ borderBottomWidth: 1 });
  });

  test("점 표시는 아이콘을 그리지 않는다", async () => {
    await render(<IconPointList marker="dot" panel items={[{ text: "가게가 받았을 때" }]} />);
    expect(screen.queryByTestId("icon-idCard", HIDDEN)).toBeNull();
    expect(screen.getByText("가게가 받았을 때")).toBeTruthy();
  });

  test("단계 표시: 끝남 체크, 지금 기다림 점과 600, 아직 회색", async () => {
    await render(
      <IconPointList
        items={[
          { text: "신분증", state: "done" },
          { text: "돈 정하기", state: "now" },
          { text: "길 열기", state: "todo" },
        ]}
      />,
    );
    expect(screen.getByTestId("icon-check", HIDDEN)).toBeTruthy();
    expect(screen.getAllByTestId("pulse-dot", HIDDEN)).toHaveLength(3);
    expect(screen.getByText("돈 정하기")).toHaveStyle({ fontFamily: fontFamilyFor("600")});
    expect(screen.getByText("길 열기")).toHaveStyle({ color: color.muted });
  });
});
