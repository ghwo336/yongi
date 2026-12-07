import type { Meta, StoryObj } from "@storybook/react-native";
import { SheetFail } from "./SheetState";

const meta = {
  title: "base/SheetState",
  component: SheetFail,
  args: { label: "못 불러왔어요", retryLabel: "다시 시도", onRetry: () => undefined },
} satisfies Meta<typeof SheetFail>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Fail: Story = {};
export const FailOffline: Story = { args: { disabled: true } };
