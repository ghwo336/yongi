import type { Meta, StoryObj } from "@storybook/react-native";
import { OfferRow } from "./OfferRow";

const meta = {
  title: "errand/OfferRow",
  component: OfferRow,
  args: { icon: "flower", title: "작약 꽃다발", sub: "내일 오전 도착", price: "62,000원" },
} satisfies Meta<typeof OfferRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithPrice: Story = {};
/** 금액 없음, 출처 있음 (먼저 제안: Calendar 보드) */
export const NoPriceWithSource: Story = {
  args: { icon: "reserve", iconSize: 40, title: "팀 송년회", sub: "12월 4일 금요일 저녁 7시, 4명", price: undefined, note: "구글 캘린더에서 봤어용" },
};
