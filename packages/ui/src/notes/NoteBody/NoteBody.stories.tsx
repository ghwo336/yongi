import { View } from "react-native";
import type { Meta, StoryObj } from "@storybook/react-native";
import { NoteBody } from "./NoteBody";

const meta = {
  title: "notes/NoteBody",
  component: NoteBody,
  args: { md: "" },
  decorators: [
    (Story) => (
      <View style={{ padding: 20 }}>
        <Story />
      </View>
    ),
  ],
} satisfies Meta<typeof NoteBody>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 목록과 문단 (NoteDoc) */
export const ListAndParagraph: Story = {
  args: {
    md: "- **생신** 3월 2일\n- **좋아하는 것** 꽃, 특히 프리지어\n- **지난 선물** 2025년 생신에 스카프\n\n전화는 저녁에 하는 걸 좋아하세요.",
  },
};
/** 링크 (있음, 없어짐) */
export const Links: Story = {
  args: {
    md: "- **사는 곳** [[장소/엄마 집]]\n- **다니던 곳** [[장소/옛 회사]]",
    links: [
      { path: "장소/엄마 집", label: "장소 › 엄마 집", exists: true },
      { path: "장소/옛 회사", label: "장소 › 옛 회사", exists: false },
    ],
    onLink: () => undefined,
  },
};
/** 굵게 없는 글 */
export const NoBold: Story = { args: { md: "- 생신 3월 2일\n- 좋아하는 것 꽃\n\n저녁 전화를 좋아하세요." } };
/** 긴 글 */
export const Long: Story = {
  args: {
    md: `${Array.from({ length: 8 }, (_, i) => `- **항목 ${i + 1}** 꽃을 좋아하셔서 생신마다 프리지어를 보내 드렸고, 무릎이 안 좋으셔서 계단 많은 곳은 피해요.`).join("\n")}\n\n전화는 저녁에 하는 걸 좋아하세요. 오전에는 받지 않으세요.\n\n주말에는 보통 집에 계세요.`,
  },
};
