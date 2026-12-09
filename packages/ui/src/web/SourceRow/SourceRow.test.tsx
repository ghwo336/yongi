import { fontFamilyFor } from "../../Text";
import { fireEvent, render, screen, userEvent } from "@testing-library/react-native";
import { HIDDEN } from "../../testing";
import { color } from "../../tokens";
import { SourceRow } from "./SourceRow";

describe("SourceRow", () => {
  test("링크 역할, 제목과 주소와 본 시각과 열기 글을 읽는다", async () => {
    const onPress = jest.fn();
    await render(<SourceRow title="SRT 승차권 예매" host="srail.kr" seen="오후 5:20에 봄" openLabel="앱 밖에서 열기" onPress={onPress} />);
    await userEvent.press(screen.getByRole("link", { name: "SRT 승차권 예매, srail.kr · 오후 5:20에 봄, 앱 밖에서 열기" }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  test("덮개는 네모다: 혼자 둥근 줄이 아니라 시트 안 줄 (DR-96)", async () => {
    await render(<SourceRow title="가" host="a.kr" seen="오후 5:20에 봄" onPress={() => undefined} />);
    expect(screen.getByTestId("press-overlay")).toHaveStyle({ borderTopLeftRadius: 0, borderBottomRightRadius: 0 });
  });

  test("흰 상자 36 모서리 10, 지구 아이콘, 오른쪽 바깥 링크 아이콘", async () => {
    await render(<SourceRow title="가" host="a.kr" seen="오후 5:20에 봄" onPress={() => undefined} />);
    expect(screen.getByTestId("source-row-box")).toHaveStyle({ width: 36, height: 36, borderRadius: 10, backgroundColor: color.bg });
    expect(screen.getByTestId("icon-globe", HIDDEN)).toBeTruthy();
    expect(screen.getByTestId("icon-external", HIDDEN)).toBeTruthy();
  });

  test("최소 높이 60, 제목 15/600, 아래 글 13 muted 한 줄", async () => {
    await render(<SourceRow title="가" host="a.kr" seen="오후 5:20에 봄" onPress={() => undefined} />);
    expect(screen.getByTestId("source-row")).toHaveStyle({ minHeight: 60, paddingVertical: 8, gap: 12, borderBottomWidth: 1, borderBottomColor: color.line });
    expect(screen.getByText("가")).toHaveStyle({ fontSize: 15, fontFamily: fontFamilyFor("600") });
    expect(screen.getByText("a.kr · 오후 5:20에 봄")).toHaveStyle({ fontSize: 13, color: color.muted });
    expect(screen.getByText("a.kr · 오후 5:20에 봄").props.numberOfLines).toBe(1);
  });

  test("마지막 줄은 선이 없다", async () => {
    await render(<SourceRow title="가" host="a.kr" seen="x" last onPress={() => undefined} />);
    expect(screen.getByTestId("source-row")).toHaveStyle({ borderBottomWidth: 0 });
  });

  test("누르는 동안 줄 전체에 ink 6% 덮개, 크기 그대로 (DR-91)", async () => {
    await render(<SourceRow title="열차" host="a.kr" seen="오후 5:19에 봄" onPress={() => undefined} />);
    await fireEvent(screen.getByTestId("source-row"), "responderGrant", { nativeEvent: { touches: [], pageX: 0, pageY: 0, locationX: 0, locationY: 0, timestamp: 0 }, persist: () => undefined });
    expect(screen.getByTestId("press-overlay")).toHaveStyle({ opacity: 1, backgroundColor: color.pressOverlay });
  });
});
