import type { Meta, StoryObj } from "@storybook/react-native";
import { wonToAokrw } from "@yongi/shared";
import { QuickAmountChips } from "./QuickAmountChips";

const meta = {
  title: "money/QuickAmountChips",
  component: QuickAmountChips,
  args: {
    items: [
      { label: "+5만", add: wonToAokrw(50000n) },
      { label: "+10만", add: wonToAokrw(100000n) },
      { label: "+50만", add: wonToAokrw(500000n) },
    ],
    onAdd: () => {},
  },
} satisfies Meta<typeof QuickAmountChips>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
