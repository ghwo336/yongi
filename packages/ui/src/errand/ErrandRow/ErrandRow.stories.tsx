import type { Meta, StoryObj } from "@storybook/react-native";
import { ErrandRow } from "./ErrandRow";

const meta = {
  title: "errand/ErrandRow",
  component: ErrandRow,
  args: {
    icon: "order",
    title: "점심, 김밥 외 1개",
    sub: "주문 서비스, 오후 12:10",
    amount: "9,500원",
    status: { label: "다녀옴", tone: "muted" },
    onPress: () => {},
  },
} satisfies Meta<typeof ErrandRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Done: Story = {};
export const Failed: Story = {
  args: { icon: "flower", title: "꽃다발 주문", sub: "한 번에 쓸 돈 5만 원을 넘었어요", amount: "62,000원", struck: true, status: { label: "못 감", tone: "danger" } },
};
export const Running: Story = {
  args: { icon: "reserve", title: "강남 화로 예약", sub: "보증금 20,000원 들고 가는 중", amount: undefined, status: { label: "하는 중", tone: "accent" } },
};
