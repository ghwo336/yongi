import { View } from "react-native";
import type { Meta, StoryObj } from "@storybook/react-native";
import { ChatMark } from "./ChatMark";

const meta = {
  title: "chat/ChatMark",
  component: ChatMark,
  args: { icon: "book", links: [{ label: "회사", onPress: () => undefined }], align: "start" },
  decorators: [
    (Story) => (
      <View style={{ padding: 16 }}>
        <Story />
      </View>
    ),
  ],
} satisfies Meta<typeof ChatMark>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 노트에 적었어요 (내 말 아래, 오른쪽 맞춤) */
export const Wrote: Story = { args: { lead: "노트에 적었어요: ", align: "end" } };
/** 노트에서 봤어요 하나 (용이 말 아래, 왼쪽 맞춤) */
export const SawOne: Story = { args: { lead: "노트에서 봤어요: ", links: [{ label: "음식", onPress: () => undefined }] } };
/** 노트에서 봤어요 둘 */
export const SawTwo: Story = {
  args: {
    lead: "노트에서 봤어요: ",
    links: [
      { label: "음식", onPress: () => undefined },
      { label: "회사", onPress: () => undefined },
    ],
  },
};
/** 웹 출처 (줄 전체가 출처 시트로) */
export const WebSource: Story = {
  args: { icon: "globe", links: [{ label: "srail.kr" }], tail: " 외 1곳에서 찾았어요 · 오후 5:20", onPress: () => undefined },
};
/** 링크 없어짐 (문서가 지워져 회색 글, 누를 수 없음) */
export const LinkGone: Story = { args: { lead: "노트에서 봤어요: ", links: [{ label: "음식" }] } };
/** 누르는 동안 (0.6): 시안에 눌린 모양이 없어 투명도만. 링크가 둘이면 누른 쪽만. 하네스에서 눌러 본다 */
export const Pressed: Story = {
  args: {
    lead: "노트에서 봤어요: ",
    links: [
      { label: "음식", onPress: () => undefined },
      { label: "회사", onPress: () => undefined },
    ],
  },
};
