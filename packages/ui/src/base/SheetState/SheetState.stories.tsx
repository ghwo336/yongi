import type { Meta, StoryObj } from "@storybook/react-native";
import { SheetFail, SheetLoading } from "./SheetState";

const meta = {
  title: "base/SheetState",
  component: SheetFail,
  args: { label: "못 불러왔어요", retryLabel: "다시 시도", onRetry: () => undefined },
} satisfies Meta<typeof SheetFail>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 불러오는 중 */
export const Loading: Story = { render: () => <SheetLoading label="불러오는 중" /> };
export const Fail: Story = {};
export const FailOffline: Story = { args: { disabled: true } };
