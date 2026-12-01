import type { Meta, StoryObj } from "@storybook/react-native";
import { TopBar } from "./TopBar";

const meta = {
  title: "base/TopBar",
  component: TopBar,
  args: { onBack: () => undefined, backLabel: "뒤로" },
} satisfies Meta<typeof TopBar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithTitle: Story = { args: { title: "알림" } };
export const WithoutTitle: Story = {};
/** 뒤로 버튼 없음 (게이트로 바로 온 Pick) */
export const WithoutBack: Story = { args: { onBack: undefined } };
