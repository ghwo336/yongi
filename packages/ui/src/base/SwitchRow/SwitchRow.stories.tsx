import type { Meta, StoryObj } from "@storybook/react-native";
import { SwitchRow } from "./SwitchRow";

const meta = {
  title: "base/SwitchRow",
  component: SwitchRow,
  args: { title: "가게가 받았을 때", desc: "예약 확인, 주문 접수", value: true, onChange: () => undefined },
} satisfies Meta<typeof SwitchRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const On: Story = { args: { value: true } };
export const Off: Story = { args: { value: false } };
/** 비활성 (끊김) */
export const Disabled: Story = { args: { disabled: true } };
