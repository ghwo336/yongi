import type { Meta, StoryObj } from "@storybook/react-native";
import { BlockButton } from "./BlockButton";

const meta = {
  title: "base/BlockButton",
  component: BlockButton,
  args: { label: "파우치로 시작하기", onPress: () => undefined, kind: "primary", size: "md" },
} satisfies Meta<typeof BlockButton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Primary: Story = { args: { kind: "primary" } };
export const Danger: Story = { args: { kind: "danger", label: "계정 지우기" } };
export const Md52: Story = { args: { size: "md" } };
export const Sheet54: Story = { args: { size: "sheet", label: "파우치로 승인" } };
export const Disabled: Story = { args: { disabled: true } };
export const Busy: Story = { args: { busy: true } };
