import type { Meta, StoryObj } from "@storybook/react-native";
import { BalanceCard } from "./BalanceCard";

const noop = () => {};

const meta = {
  title: "money/BalanceCard",
  component: BalanceCard,
  args: {
    label: "내 파우치 지갑",
    amount: "54,000원",
    address: "0x9c2e…41ab",
    topUpLabel: "채우기",
    copyLabel: "주소 복사",
    copiedLabel: "복사했어요",
    onTopUp: noop,
    onCopy: noop,
  },
} satisfies Meta<typeof BalanceCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
/** 복사한 뒤 2초 (WalletEmpty 보드). 잔액 0원 */
export const Copied: Story = { args: { amount: "0원", copied: true } };
