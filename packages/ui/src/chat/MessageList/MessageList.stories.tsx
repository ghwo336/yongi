import type { Meta, StoryObj } from "@storybook/react-native";
import { Text } from "react-native";
import { Bubble } from "../Bubble";
import { MessageList } from "./MessageList";

type Item = { id: string; from: "me" | "yongi"; text: string };

const make = (count: number): Item[] =>
  Array.from({ length: count }, (_, index) => ({
    id: String(index),
    from: index % 2 === 0 ? "yongi" : "me",
    text: `${index + 1}번째 말`,
  }));

const meta = {
  title: "chat/MessageList",
  component: MessageList<Item>,
  args: {
    items: make(3),
    keyOf: (item) => item.id,
    renderItem: (item) => <Bubble from={item.from} text={item.text} speakerLabel={item.from === "me" ? "나" : "꽃용이"} />,
  },
} satisfies Meta<typeof MessageList<Item>>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 비었음 */
export const Empty: Story = { args: { items: [] } };
/** 짧음 */
export const Short: Story = { args: { items: make(3) } };
/** 김 (스크롤) */
export const Long: Story = { args: { items: make(40) } };
/** 카드와 말풍선 섞기 */
export const Mixed: Story = {
  args: {
    items: make(4),
    renderItem: (item) => (item.id === "1" ? <Text>카드 자리</Text> : <Bubble from={item.from} text={item.text} speakerLabel="꽃용이" />),
  },
};
