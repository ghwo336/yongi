import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { color } from "../../tokens";
import { KindTag } from "./KindTag";

const meta = { title: "base/KindTag", component: KindTag, args: { label: "중고 팔기" } } satisfies Meta<typeof KindTag>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 심부름 줄 제목 앞 (바탕 없음) */
export const Default: Story = { args: { label: "중고 팔기" } };
/** 진행 카드(회색 판) 안: 흰 바탕 */
export const OnSurface: Story = {
  args: { label: "예약", onSurface: true },
  render: (args) => (
    <View style={{ backgroundColor: color.surface, padding: 12 }}>
      <KindTag {...args} />
    </View>
  ),
};
/** 가장 긴 글 */
export const Long: Story = { args: { label: "중고 구하기" } };
/** 종류 글 아홉 */
export const All: Story = {
  render: () => (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
      {["중고 팔기", "중고 구하기", "주문", "예약", "기차", "전화", "구독", "일정", "환불 전화"].map((label) => (
        <KindTag key={label} label={label} />
      ))}
    </View>
  ),
};
