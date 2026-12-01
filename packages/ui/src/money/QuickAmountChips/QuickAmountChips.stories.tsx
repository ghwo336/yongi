import type { Meta, StoryObj } from "@storybook/react-native";
import { QuickAmountChips } from "./QuickAmountChips";

const meta = {
  title: "money/QuickAmountChips",
  component: QuickAmountChips,
  args: {
    items: [
      { label: "+5만", add: 50000n },
      { label: "+10만", add: 100000n },
      { label: "+50만", add: 500000n },
    ],
    onAdd: () => {},
  },
} satisfies Meta<typeof QuickAmountChips>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
