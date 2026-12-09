import { fireEvent, render, screen } from "@testing-library/react-native";
import { createRef } from "react";
import { AccessibilityInfo, Text } from "react-native";
import type { FlatList } from "react-native";
import { MessageList } from "./MessageList";
import { LIST_BOTTOM_PAD, LIST_TOP_PAD, SAME_MESSAGE_GAP, styles as listStyles } from "./MessageList.styles";
import { space } from "../../tokens";

const SEPARATOR_HEIGHT = (listStyles.separator as { height: number }).height;

type Item = { id: string; text: string };
const items: Item[] = [
  { id: "c", text: "셋째" },
  { id: "b", text: "둘째" },
  { id: "a", text: "첫째" },
];

describe("MessageList", () => {
  test("항목을 renderItem으로 그린다", async () => {
    await render(<MessageList items={items} keyOf={(item) => item.id} renderItem={(item) => <Text>{item.text}</Text>} />);
    expect(screen.getByText("첫째")).toBeTruthy();
    expect(screen.getByText("셋째")).toBeTruthy();
  });

  test("footer는 목록 끝 자리에, listRef로 스크롤을 다룰 수 있다", async () => {
    const listRef = createRef<FlatList<Item>>();
    await render(<MessageList items={items} keyOf={(item) => item.id} renderItem={(item) => <Text>{item.text}</Text>} footer={<Text>끝자리</Text>} listRef={listRef} />);
    expect(screen.getByText("끝자리")).toBeTruthy();
    expect(typeof listRef.current?.scrollToOffset).toBe("function");
  });

  test("관성 스크롤 시작과 끝을 알린다 (탭 밀기 막기용)", async () => {
    const begin = jest.fn();
    const end = jest.fn();
    await render(<MessageList items={items} keyOf={(item) => item.id} renderItem={(item) => <Text>{item.text}</Text>} onMomentumScrollBegin={begin} onMomentumScrollEnd={end} />);
    await fireEvent(screen.getByTestId("message-list"), "momentumScrollBegin");
    expect(begin).toHaveBeenCalledTimes(1);
    expect(end).not.toHaveBeenCalled();
    await fireEvent(screen.getByTestId("message-list"), "momentumScrollEnd");
    expect(end).toHaveBeenCalledTimes(1);
  });

  test("비어 있어도 뜬다", async () => {
    await render(<MessageList items={[]} keyOf={(item: Item) => item.id} renderItem={(item: Item) => <Text>{item.text}</Text>} />);
    expect(screen.getByTestId("message-list")).toBeTruthy();
  });

  test("보드 여백: 화면 아래 170(입력창, 메뉴바 자리), 위 14, 짧으면 화면 위에 붙는다", async () => {
    await render(<MessageList items={items} keyOf={(item) => item.id} renderItem={(item) => <Text>{item.text}</Text>} />);
    const style = screen.getByTestId("message-list").props.contentContainerStyle;
    // inverted라 paddingTop이 화면 아래, flex-end가 화면 위
    expect(style).toMatchObject({ paddingTop: LIST_BOTTOM_PAD, paddingBottom: LIST_TOP_PAD, flexGrow: 1, justifyContent: "flex-end" });
    expect(LIST_BOTTOM_PAD).toBe(170);
    expect(LIST_TOP_PAD).toBe(14);
  });

  test("아래부터 쌓인다 (inverted)", async () => {
    await render(<MessageList items={items} keyOf={(item) => item.id} renderItem={(item) => <Text>{item.text}</Text>} />);
    expect(screen.getByTestId("message-list").props.inverted).toBe(true);
  });

  test("끝에 닿으면 onEndReached", async () => {
    const onEndReached = jest.fn();
    await render(
      <MessageList items={items} keyOf={(item) => item.id} renderItem={(item) => <Text>{item.text}</Text>} onEndReached={onEndReached} />,
    );
    await fireEvent(screen.getByTestId("message-list"), "endReached");
    expect(onEndReached).toHaveBeenCalledTimes(1);
  });

  test("목록 전체를 live region으로 두지 않는다", async () => {
    await render(<MessageList items={items} keyOf={(item) => item.id} renderItem={(item) => <Text>{item.text}</Text>} />);
    expect(screen.getByTestId("message-list").props.accessibilityLiveRegion).toBeUndefined();
  });

  test("새로 들어온 항목 중 글을 준 것만 한 번 읽는다 (처음 항목, 제자리 갱신은 안 읽는다)", async () => {
    const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => undefined);
    announce.mockClear();
    const keyOf = (item: Item) => item.id;
    const renderItem = (item: Item) => <Text>{item.text}</Text>;
    const announceOf = (item: Item) => (item.id.startsWith("y") ? item.text : undefined);
    const first: Item[] = [{ id: "y1", text: "처음" }];
    const view = await render(<MessageList items={first} keyOf={keyOf} renderItem={renderItem} announceOf={announceOf} />);
    expect(announce).not.toHaveBeenCalled();
    await view.rerender(
      <MessageList items={[{ id: "y2", text: "새 용이 말" }, { id: "t1", text: "자막" }, ...first]} keyOf={keyOf} renderItem={renderItem} announceOf={announceOf} />,
    );
    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledWith("새 용이 말");
    await view.rerender(
      <MessageList items={[{ id: "y2", text: "새 용이 말" }, { id: "t1", text: "자막 갱신" }, ...first]} keyOf={keyOf} renderItem={renderItem} announceOf={announceOf} />,
    );
    expect(announce).toHaveBeenCalledTimes(1);
    announce.mockRestore();
  });

  test("항목 사이 간격은 chatUnit 16", async () => {
    await render(<MessageList items={["b", "a"]} keyOf={(x) => x} renderItem={(x) => <Text>{x}</Text>} />);
    expect(SEPARATOR_HEIGHT).toBe(space.chatUnit);
    expect(space.chatUnit).toBe(16);
  });

  describe("맨 아래인지 알림 (onAtBottomChange, DR-84)", () => {
    const scroll = (y: number) => ({ nativeEvent: { contentOffset: { x: 0, y }, contentSize: { width: 300, height: 2000 }, layoutMeasurement: { width: 300, height: 800 } } });
    const renderList = (onAtBottomChange: (atBottom: boolean) => void) =>
      render(<MessageList items={items} keyOf={(item) => item.id} renderItem={(item) => <Text>{item.text}</Text>} onAtBottomChange={onAtBottomChange} />);

    test("scrollEventThrottle 16", async () => {
      await renderList(jest.fn());
      expect(screen.getByTestId("message-list").props.scrollEventThrottle).toBe(16);
    });

    test("맨 아래에서 4보다 멀어지면 false, 돌아오면 true. 값이 바뀔 때만 부른다", async () => {
      const onChange = jest.fn();
      await renderList(onChange);
      const list = screen.getByTestId("message-list");
      await fireEvent.scroll(list, scroll(0));
      await fireEvent.scroll(list, scroll(4));
      expect(onChange).not.toHaveBeenCalled();
      await fireEvent.scroll(list, scroll(5));
      expect(onChange).toHaveBeenCalledTimes(1);
      expect(onChange).toHaveBeenLastCalledWith(false);
      await fireEvent.scroll(list, scroll(300));
      expect(onChange).toHaveBeenCalledTimes(1);
      await fireEvent.scroll(list, scroll(4));
      expect(onChange).toHaveBeenCalledTimes(2);
      expect(onChange).toHaveBeenLastCalledWith(true);
    });

    test("prop이 없어도 스크롤은 탈 없다", async () => {
      await render(<MessageList items={items} keyOf={(item) => item.id} renderItem={(item) => <Text>{item.text}</Text>} />);
      await fireEvent.scroll(screen.getByTestId("message-list"), scroll(100));
      expect(screen.getByTestId("message-list")).toBeTruthy();
    });
  });

  test("onScrollToIndexFailed는 목록에 그대로 넘어간다 (확인 카드까지 스크롤, DR-93)", async () => {
    const failed = jest.fn();
    await render(<MessageList items={items} keyOf={(item) => item.id} renderItem={(item) => <Text>{item.text}</Text>} onScrollToIndexFailed={failed} />);
    const info = { index: 2, highestMeasuredFrameIndex: 0, averageItemLength: 80 };
    screen.getByTestId("message-list").props.onScrollToIndexFailed(info);
    expect(failed).toHaveBeenCalledWith(info);
  });

  test("같은 메시지의 조각 사이는 4, 다른 항목 사이는 16 (DR-86)", async () => {
    type Piece = { id: string; message: string };
    const pieces: Piece[] = [
      { id: "text", message: "m2" },
      { id: "photo", message: "m2" },
      { id: "earlier", message: "m1" },
    ];
    await render(
      <MessageList items={pieces} keyOf={(item) => item.id} renderItem={(item) => <Text>{item.id}</Text>} sameMessage={(a, b) => a.message === b.message} />,
    );
    const gaps = screen.getAllByTestId("message-list-separator").map((node) => (node.props.style as { height: number }).height);
    expect(gaps).toEqual([4, 16]);
    expect(SAME_MESSAGE_GAP).toBe(4);
  });

  test("sameMessage가 없으면 모든 사이가 16", async () => {
    await render(<MessageList items={items} keyOf={(item) => item.id} renderItem={(item) => <Text>{item.text}</Text>} />);
    const gaps = screen.getAllByTestId("message-list-separator").map((node) => (node.props.style as { height: number }).height);
    expect(gaps).toEqual([16, 16]);
  });
});
