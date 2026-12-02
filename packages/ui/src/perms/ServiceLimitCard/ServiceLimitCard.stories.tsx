import type { Meta, StoryObj } from "@storybook/react-native";
import { ServiceLimitCard } from "./ServiceLimitCard";

const meta = {
  title: "perms/ServiceLimitCard",
  component: ServiceLimitCard,
  args: {
    icon: "reserve",
    name: "예약 서비스",
    until: "12월 7일까지",
    enabled: true,
    usage: { usedLabel: "20,000원 씀", limitLabel: "150,000원까지", ratio: 0.13 },
    memo: "한 번에 5만 원까지",
    switchLabel: "예약 서비스 권한",
    onToggle: () => undefined,
    onPress: () => undefined,
  },
} satisfies Meta<typeof ServiceLimitCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const On: Story = {};
export const Off: Story = { args: { enabled: false } };
/** 다 씀 (100%) */
export const Spent: Story = {
  args: { icon: "subscribe", name: "커피 구독", usage: { usedLabel: "4,500원 씀", limitLabel: "4,500원까지", ratio: 1 }, memo: "다음 결제 12월 7일" },
};
/** 흐림 (멈춤: 막대, 메모 없음) */
export const Dim: Story = { args: { dim: true, enabled: false, until: "12월 7일까지, 멈춤" } };
