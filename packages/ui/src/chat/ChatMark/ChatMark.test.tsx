import { fontFamilyFor } from "../../Text";
import { fireEvent, render, screen, userEvent } from "@testing-library/react-native";
import { HIDDEN } from "../../testing";
import { color } from "../../tokens";
import { ChatMark } from "./ChatMark";

describe("ChatMark", () => {
  test("아이콘 14, 글 12 muted, 링크 글은 ink 600, 최소 높이 28, 위 -10", async () => {
    await render(<ChatMark icon="book" lead="노트에 적었어요: " links={[{ label: "회사", onPress: () => undefined }]} align="end" />);
    expect(screen.getByTestId("chat-mark")).toHaveStyle({ minHeight: 28, marginTop: -10, alignSelf: "flex-end", paddingHorizontal: 4 });
    expect(screen.getByTestId("icon-book", HIDDEN)).toBeTruthy();
    expect(screen.getByText("노트에 적었어요: ", { exact: false })).toHaveStyle({ fontSize: 12, color: color.muted });
    expect(screen.getByText("회사")).toHaveStyle({ color: color.ink, fontFamily: fontFamilyFor("600") });
  });

  test("start는 왼쪽 맞춤", async () => {
    await render(<ChatMark icon="book" links={[{ label: "음식" }]} align="start" />);
    expect(screen.getByTestId("chat-mark")).toHaveStyle({ alignSelf: "flex-start" });
  });

  test("링크가 둘이면 각각 누른다", async () => {
    const a = jest.fn();
    const b = jest.fn();
    await render(
      <ChatMark
        icon="book"
        lead="노트에서 봤어요: "
        links={[
          { label: "음식", onPress: a },
          { label: "회사", onPress: b },
        ]}
        align="start"
      />,
    );
    await userEvent.press(screen.getByRole("link", { name: "음식" }));
    await userEvent.press(screen.getByRole("link", { name: "회사" }));
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
  });

  test("링크가 둘이면 누르는 동안 누른 쪽만 0.6", async () => {
    await render(
      <ChatMark
        icon="book"
        links={[
          { label: "음식", onPress: () => undefined },
          { label: "회사", onPress: () => undefined },
        ]}
        align="start"
      />,
    );
    await fireEvent(screen.getByText("음식"), "pressIn");
    expect(screen.getByText("음식")).toHaveStyle({ opacity: 0.6 });
    expect(screen.getByText("회사")).not.toHaveStyle({ opacity: 0.6 });
    await fireEvent(screen.getByText("음식"), "pressOut");
    expect(screen.getByText("음식")).not.toHaveStyle({ opacity: 0.6 });
  });

  test("링크 없어짐: onPress가 없으면 회색 글이고 링크가 아니다", async () => {
    await render(<ChatMark icon="book" lead="노트에서 봤어요: " links={[{ label: "음식" }]} align="start" />);
    expect(screen.getByText("음식")).toHaveStyle({ color: color.muted });
    expect(screen.queryByRole("link")).toBeNull();
  });

  test("onPress가 있으면 줄 전체가 링크 하나, tail을 붙여 읽는다", async () => {
    const onPress = jest.fn();
    await render(
      <ChatMark icon="globe" links={[{ label: "srail.kr" }]} tail=" 외 1곳에서 찾았어요 · 오후 5:20" align="start" onPress={onPress} />,
    );
    await userEvent.press(screen.getByRole("link", { name: "srail.kr 외 1곳에서 찾았어요 · 오후 5:20" }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});
