import { fireEvent, render, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import { MessageList } from "./MessageList";
import { LIST_BOTTOM_PAD, LIST_TOP_PAD } from "./MessageList.styles";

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
});
