import { fontFamilyFor } from "../../Text";
import { fireEvent, render, screen, userEvent } from "@testing-library/react-native";
import { HIDDEN } from "../../testing";
import { color } from "../../tokens";
import { NoteListRow } from "./NoteListRow";

describe("NoteListRow", () => {
  test('버튼이고 "제목, 아래 글, 값"으로 읽힌다', async () => {
    const onPress = jest.fn();
    await render(<NoteListRow icon="person" title="나" sub="12월 6일에 고침" value="문서 3개" onPress={onPress} />);
    await userEvent.press(screen.getByRole("button", { name: "나, 12월 6일에 고침, 문서 3개" }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  test("최소 높이 60, 안쪽 위아래 8, 아래 선 1 line", async () => {
    await render(<NoteListRow title="엄마" sub="꽃" onPress={() => undefined} />);
    expect(screen.getByTestId("note-list-row")).toHaveStyle({ minHeight: 60, paddingVertical: 8, gap: 12, borderBottomWidth: 1, borderBottomColor: color.line });
  });

  test("제목 15/600, 아래 글은 13 muted 한 줄(말줄임), 값 14 muted, 꺾쇠 있음", async () => {
    await render(<NoteListRow icon="person" title="나" sub="긴 글" value="문서 3개" onPress={() => undefined} />);
    expect(screen.getByText("나")).toHaveStyle({ fontSize: 15, fontFamily: fontFamilyFor("600") });
    expect(screen.getByText("긴 글")).toHaveStyle({ fontSize: 13, color: color.muted });
    expect(screen.getByText("긴 글").props.numberOfLines).toBe(1);
    expect(screen.getByText("문서 3개")).toHaveStyle({ fontSize: 14, color: color.muted });
    expect(screen.getByTestId("icon-chevron", HIDDEN)).toBeTruthy();
    expect(screen.getByTestId("icon-person", HIDDEN)).toBeTruthy();
  });

  test("아이콘이 없으면 그리지 않는다", async () => {
    await render(<NoteListRow title="엄마" sub="꽃" onPress={() => undefined} />);
    expect(screen.queryByTestId("icon-person", HIDDEN)).toBeNull();
  });

  test("last면 아래 선이 없다", async () => {
    await render(<NoteListRow title="엄마" sub="꽃" last onPress={() => undefined} />);
    expect(screen.getByTestId("note-list-row")).toHaveStyle({ borderBottomWidth: 0 });
  });

  test("비활성이면 누르지 않는다", async () => {
    const onPress = jest.fn();
    await render(<NoteListRow title="엄마" sub="꽃" disabled onPress={onPress} />);
    await userEvent.press(screen.getByText("엄마"));
    expect(onPress).not.toHaveBeenCalled();
    expect(screen.getByRole("button")).toBeDisabled();
  });

  test("누르는 동안 줄 전체에 ink 6% 덮개, 크기 그대로 (DR-91)", async () => {
    await render(<NoteListRow title="나" sub="글" onPress={() => undefined} />);
    await fireEvent(screen.getByTestId("note-list-row"), "responderGrant", { nativeEvent: { touches: [], pageX: 0, pageY: 0, locationX: 0, locationY: 0, timestamp: 0 }, persist: () => undefined });
    expect(screen.getByTestId("press-overlay")).toHaveStyle({ opacity: 1, backgroundColor: color.pressOverlay });
  });
});
