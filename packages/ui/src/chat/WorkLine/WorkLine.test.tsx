import { render, screen } from "@testing-library/react-native";
import { AccessibilityInfo, Platform } from "react-native";
import { color } from "../../tokens";
import { WorkLine } from "./WorkLine";

describe("WorkLine", () => {
  test("아이콘 14 + 12 muted 글 한 줄, 위 말풍선과 사이 6 (목록 간격에서 -10)", async () => {
    await render(<WorkLine icon="globe" label="웹에서 찾는 중" />);
    expect(screen.getByText("웹에서 찾는 중")).toHaveStyle({ fontSize: 12, lineHeight: 17, color: color.muted });
    expect(screen.getByTestId("work-line")).toHaveStyle({ marginTop: -10, paddingHorizontal: 6, alignSelf: "flex-start" });
    expect(screen.getByTestId("icon-globe", { includeHiddenElements: true })).toBeTruthy();
    expect(screen.queryByTestId("work-line-slow")).toBeNull();
  });

  test("둘째 줄은 왼쪽 20 들여 쓴다 (오래 걸림)", async () => {
    await render(<WorkLine icon="globe" label="웹에서 찾는 중" slowLabel="시간이 조금 걸리고 있어요. 그만하려면 멈추기를 눌러 주세요." />);
    expect(screen.getByTestId("work-line-slow")).toHaveStyle({ paddingLeft: 20, color: color.muted });
    expect(screen.getByTestId("work-line-slow").props.accessibilityLiveRegion).toBe("polite");
  });

  test("답 중간이면 끝에 점 4 x 3 muted", async () => {
    await render(<WorkLine icon="search" label="자리 확인하는 중" dots />);
    const dots = screen.getAllByTestId("pulse-dot", { includeHiddenElements: true });
    expect(dots).toHaveLength(3);
    expect(dots[0]).toHaveStyle({ width: 4, height: 4, backgroundColor: color.muted });
  });

  test("점은 기본이 아니다", async () => {
    await render(<WorkLine icon="search" label="자리 확인하는 중" />);
    expect(screen.queryAllByTestId("pulse-dot", { includeHiddenElements: true })).toHaveLength(0);
  });

  test("한 줄은 읽을 수 있는 글을 가진다", async () => {
    await render(<WorkLine icon="note" label="노트 보는 중" />);
    expect(screen.getByLabelText("노트 보는 중")).toBeTruthy();
  });

  test("둘째 줄이 나타날 때 한 번 읽어 준다 (iOS), 한 줄은 읽어 주지 않는다", async () => {
    const original = Platform.OS;
    Platform.OS = "ios";
    const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => undefined);
    announce.mockClear();
    const view = await render(<WorkLine icon="globe" label="웹에서 찾는 중" />);
    expect(announce).not.toHaveBeenCalled();
    await view.rerender(<WorkLine icon="globe" label="웹에서 찾는 중" slowLabel="오래 걸려요" />);
    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledWith("오래 걸려요");
    announce.mockRestore();
    Platform.OS = original;
  });
});
