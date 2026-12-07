import { View } from "react-native";
import type { Meta, StoryObj } from "@storybook/react-native";
import { NoteSummary } from "./NoteSummary";

const meta = {
  title: "notes/NoteSummary",
  component: NoteSummary,
  args: {
    species: "flower",
    title: "꽃용이가 아는 호재님",
    text: "강남에서 일하다 이제 판교로 출근해요. 점심은 분식을 자주 시키고, 기차는 일반실 창가를 좋아해요. 오전에는 전화를 싫어해요.",
    meta: "12월 7일에 고침",
  },
  decorators: [
    (Story) => (
      <View style={{ padding: 20 }}>
        <Story />
      </View>
    ),
  ],
} satisfies Meta<typeof NoteSummary>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const LongText: Story = {
  args: {
    text: "강남에서 일하다 이제 판교로 출근해요. 점심은 분식을 자주 시키고, 기차는 일반실 창가를 좋아해요. 오전에는 전화를 싫어해요. 엄마 생신은 3월 2일이고 꽃을 좋아하세요. 저녁에 전화하는 걸 좋아하세요. 금요일 저녁에는 보통 약속이 있어서 예약은 토요일로 잡는 편이에요. 매운 음식은 잘 못 먹고 해산물을 좋아해요. 출장이 잦아서 기차는 늘 일반실 창가를 고르고, 영수증은 꼭 챙겨 둬요. 월말에는 정산 때문에 바빠서 전화를 피해요.",
  },
};
