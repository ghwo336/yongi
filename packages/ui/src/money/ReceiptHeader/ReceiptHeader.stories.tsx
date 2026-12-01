import type { Meta, StoryObj } from "@storybook/react-native";
import { ReceiptHeader } from "./ReceiptHeader";

const meta = {
  title: "money/ReceiptHeader",
  component: ReceiptHeader,
  args: { label: "마루 체인이 확인한 영수증", amount: "20,000원", sub: "강남 화로 보증금" },
} satisfies Meta<typeof ReceiptHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Pay: Story = {};
/** 환불: 금액이 good 색 (RefundReceipt 보드) */
export const Refund: Story = {
  args: { kind: "refund", label: "마루 체인이 확인한 환불", amount: "+20,000원", sub: "강남 화로 보증금 돌려받음" },
};
