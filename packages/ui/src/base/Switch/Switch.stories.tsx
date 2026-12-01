import type { Meta, StoryObj } from "@storybook/react-native";
import { Switch } from "./Switch";

const meta = {
  title: "base/Switch",
  component: Switch,
  args: { value: true, onChange: () => undefined, label: "예약 서비스 권한" },
} satisfies Meta<typeof Switch>;

export default meta;
type Story = StoryObj<typeof meta>;

export const On: Story = { args: { value: true } };
export const Off: Story = { args: { value: false } };
export const Disabled: Story = { args: { value: true, disabled: true } };
/** 진행 중 (서명 대기) */
export const Busy: Story = { args: { value: true, busy: true } };
