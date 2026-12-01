import type { Meta, StoryObj } from "@storybook/react-native";
import { FloatingTabBar } from "./FloatingTabBar";

const labels = { chat: "대화", errands: "심부름 내역", perms: "내 권한", me: "나" };

const meta = {
  title: "base/FloatingTabBar",
  component: FloatingTabBar,
  args: { active: "chat", onSelect: () => undefined, labels },
} satisfies Meta<typeof FloatingTabBar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ChatActive: Story = { args: { active: "chat" } };
export const ErrandsActive: Story = { args: { active: "errands" } };
export const PermsActive: Story = { args: { active: "perms" } };
export const MeActive: Story = { args: { active: "me" } };
