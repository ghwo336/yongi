import type { Meta, StoryObj } from "@storybook/react-native";
import { TxRow } from "./TxRow";

const meta = {
  title: "money/TxRow",
  component: TxRow,
  args: { title: "강남 화로 보증금", at: "오늘 오후 5:24", amount: "-20,000원", direction: "out" },
} satisfies Meta<typeof TxRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Out: Story = {};
export const In: Story = { args: { title: "채우기", at: "오늘 오후 5:10", amount: "+50,000원", direction: "in" } };
