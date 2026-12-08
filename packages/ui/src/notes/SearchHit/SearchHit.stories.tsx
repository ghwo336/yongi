import { View } from "react-native";
import type { Meta, StoryObj } from "@storybook/react-native";
import { color } from "../../tokens";
import { SearchHit } from "./SearchHit";

const meta = {
  title: "notes/SearchHit",
  component: SearchHit,
  args: { branch: "사람", title: "엄마", snippet: "생신 3월 2일, 꽃 좋아함, 저녁 통화", onPress: () => undefined },
  decorators: [
    (Story) => (
      <View style={{ padding: 20 }}>
        <View style={{ backgroundColor: color.surface, borderRadius: 20, paddingHorizontal: 16 }}>
          <Story />
        </View>
      </View>
    ),
  ],
} satisfies Meta<typeof SearchHit>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = { args: { branch: "반복 일정", title: "주말", snippet: "매달 첫 주말 엄마 집에 가요", ranges: [[8, 10]] } };
/** 굵게 둘 */
export const TwoBold: Story = { args: { branch: "자주 시키는 것", title: "꽃 배달", snippet: "엄마 집으로 프리지어, 엄마 생신 선물", ranges: [[0, 2], [15, 17]] } };
export const Last: Story = { args: { last: true } };
/** 누르는 동안 (0.6): 시안에 눌린 모양이 없어 투명도만. 하네스에서 눌러 본다 */
export const Pressed: Story = {};
