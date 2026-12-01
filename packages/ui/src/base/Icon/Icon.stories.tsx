import type { Meta, StoryObj } from "@storybook/react-native";
import { Icon } from "./Icon";

const meta = {
  title: "base/Icon",
  component: Icon,
  args: { name: "chat", size: 20, color: "ink" },
} satisfies Meta<typeof Icon>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 기본 (선 아이콘 하나) */
export const Default: Story = {};
