import type { Meta, StoryObj } from "@storybook/react-native";
import { UsageBar } from "./UsageBar";

const meta = {
  title: "perms/UsageBar",
  component: UsageBar,
  args: { usedLabel: "20,000원 씀", limitLabel: "150,000원까지", ratio: 0.13 },
} satisfies Meta<typeof UsageBar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Zero: Story = { args: { usedLabel: "0원 씀", ratio: 0 } };
export const Middle: Story = { args: { ratio: 0.5 } };
/** 100% (꽃색 그대로) */
export const Full: Story = { args: { usedLabel: "4,500원 씀", limitLabel: "4,500원까지", ratio: 1 } };
