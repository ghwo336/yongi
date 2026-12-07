import type { Meta, StoryObj } from "@storybook/react-native";
import { Text } from "react-native";
import { BlockButton } from "../BlockButton";
import { TextButton } from "../TextButton";
import { TopBar } from "../TopBar";
import { ScreenFrame } from "./ScreenFrame";

const meta = {
  title: "base/ScreenFrame",
  component: ScreenFrame,
  args: { gap: 24, children: <Text>내용</Text> },
} satisfies Meta<typeof ScreenFrame>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Top: Story = {
  args: { head: <TopBar backLabel="뒤로" onBack={() => undefined} />, bottom: <BlockButton size="md" label="다음" onPress={() => undefined} /> },
};
export const Centered: Story = {
  args: {
    centered: true,
    bottom: (
      <>
        <BlockButton size="md" label="확인" onPress={() => undefined} />
        <TextButton tone="muted" label="뒤로" onPress={() => undefined} />
      </>
    ),
  },
};
export const WithoutBottom: Story = { args: { centered: true } };
