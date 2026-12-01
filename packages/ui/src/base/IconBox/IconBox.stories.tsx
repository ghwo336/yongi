import type { Meta, StoryObj } from "@storybook/react-native";
import { IconBox } from "./IconBox";

const meta = {
  title: "base/IconBox",
  component: IconBox,
  args: { icon: "calendar", tone: "gray", size: 40 },
} satisfies Meta<typeof IconBox>;

export default meta;
type Story = StoryObj<typeof meta>;

export const White: Story = { args: { tone: "white" } };
export const Gray: Story = { args: { tone: "gray" } };
export const Accent: Story = { args: { tone: "accent" } };
export const Size36: Story = { args: { size: 36 } };
export const Size40: Story = { args: { size: 40 } };
export const Size44: Story = { args: { size: 44 } };
