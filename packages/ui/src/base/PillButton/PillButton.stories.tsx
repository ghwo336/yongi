import type { Meta, StoryObj } from "@storybook/react-native";
import { PillButton } from "./PillButton";

const meta = {
  title: "base/PillButton",
  component: PillButton,
  args: { label: "다녀와", onPress: () => undefined, kind: "primary", size: "md" },
} satisfies Meta<typeof PillButton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Primary: Story = { args: { kind: "primary" } };
export const Secondary: Story = { args: { kind: "secondary", label: "설정 열기", size: "sm" } };
export const Plain: Story = { args: { kind: "plain", label: "바꿀래" } };
export const DangerSoft: Story = { args: { kind: "dangerSoft", label: "예약 취소", size: "lg" } };
export const Sm36: Story = { args: { size: "sm" } };
export const Md44: Story = { args: { size: "md" } };
export const Lg50: Story = { args: { size: "lg" } };
export const Disabled: Story = { args: { disabled: true } };
export const Busy: Story = { args: { busy: true } };
