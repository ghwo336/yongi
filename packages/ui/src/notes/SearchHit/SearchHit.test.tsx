import { fontFamilyFor } from "../../Text";
import { fireEvent, render, screen, userEvent } from "@testing-library/react-native";
import { color } from "../../tokens";
import { SearchHit } from "./SearchHit";

describe("SearchHit", () => {
  test('"가지, 제목, 한 줄"로 읽히고 누르면 콜백', async () => {
    const onPress = jest.fn();
    await render(<SearchHit branch="사람" title="엄마" snippet="생신 3월 2일" onPress={onPress} />);
    await userEvent.press(screen.getByRole("button", { name: "사람, 엄마, 생신 3월 2일" }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  test("가지 12 muted, 제목 15/600, 한 줄 13/19 muted, 위아래 12", async () => {
    await render(<SearchHit branch="사람" title="엄마" snippet="생신" onPress={() => undefined} />);
    expect(screen.getByTestId("search-hit")).toHaveStyle({ paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: color.line });
    expect(screen.getByText("사람")).toHaveStyle({ fontSize: 12, color: color.muted });
    expect(screen.getByText("엄마")).toHaveStyle({ fontSize: 15, fontFamily: fontFamilyFor("600"), color: color.ink });
    expect(screen.getByTestId("search-hit-snippet")).toHaveStyle({ fontSize: 13, lineHeight: 19, color: color.muted });
  });

  test("ranges의 찾은 말은 ink 600", async () => {
    await render(<SearchHit branch="반복 일정" title="주말" snippet="매달 첫 주말 엄마 집에 가요" ranges={[[8, 10]]} onPress={() => undefined} />);
    expect(screen.getByText("엄마")).toHaveStyle({ color: color.ink, fontFamily: fontFamilyFor("600") });
  });

  test("굵게 둘, 겹치거나 벗어난 범위는 정리된다", async () => {
    await render(
      <SearchHit
        branch="a"
        title="b"
        snippet="엄마 집, 엄마 생신"
        ranges={[[0, 2], [6, 8], [7, 9], [50, 60]]}
        onPress={() => undefined}
      />,
    );
    expect(screen.getAllByText("엄마")).toHaveLength(2);
    expect(screen.getAllByText("엄마").every((node) => node.props.style !== undefined)).toBe(true);
  });

  test("last면 아래 선이 없다", async () => {
    await render(<SearchHit branch="a" title="b" snippet="c" last onPress={() => undefined} />);
    expect(screen.getByTestId("search-hit")).toHaveStyle({ borderBottomWidth: 0 });
  });

  test("누르는 동안 줄 전체에 ink 6% 덮개, 크기 그대로 (DR-91)", async () => {
    await render(<SearchHit branch="사람" title="엄마" snippet="생신" onPress={() => undefined} />);
    await fireEvent(screen.getByTestId("search-hit"), "responderGrant", { nativeEvent: { touches: [], pageX: 0, pageY: 0, locationX: 0, locationY: 0, timestamp: 0 }, persist: () => undefined });
    expect(screen.getByTestId("press-overlay")).toHaveStyle({ opacity: 1, backgroundColor: color.pressOverlay });
  });
});
