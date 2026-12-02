import type { Meta, StoryObj } from "@storybook/react-native";
import { HoldMeter } from "./HoldMeter";

const meta = {
  title: "market/HoldMeter",
  component: HoldMeter,
  args: { label: "판매자에게 가기까지", left: "2일 남았어요", progress: 0.33 },
} satisfies Meta<typeof HoldMeter>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 진행 0 ~ 1 */
export const ProgressStart: Story = { args: { progress: 0, left: "3일 남았어요" } };
export const ProgressMiddle: Story = { args: { progress: 0.33 } };
export const ProgressEnd: Story = { args: { progress: 1, left: "오늘 가요" } };
