import type { Meta, StoryObj } from "@storybook/react-native";
import { Text } from "react-native";
import { Bubble } from "./Bubble";

const meta = {
  title: "chat/Bubble",
  component: Bubble,
  args: { from: "yongi", text: "안녕하세용 호재님! 오늘은 뭐 다녀올까용?", speakerLabel: "꽃용이" },
} satisfies Meta<typeof Bubble>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 한 줄 */
export const OneLine: Story = {};
export const FromMe: Story = { args: { from: "me", text: "점심 늘 먹던 걸로 시켜 줘", speakerLabel: "나" } };
/** 여러 줄 */
export const MultiLine: Story = {
  args: { from: "me", text: "금요일 7시에 4명 고깃집 잡아 줘. 강남역 근처로! 자리 없으면 근처 다른 데도 찾아 줘.", speakerLabel: "나" },
};
/** 안에 부품 (영수증 링크 등) */
export const WithChildren: Story = { args: { children: <Text>안에 들어가는 부품 자리</Text> } };
/** 아래 작은 글 (footnote 12 muted, 같은 쪽 정렬) */
export const WithFootnote: Story = {
  args: { from: "me", text: "조금만 기다려 달라고 전해 줘", speakerLabel: "나", footnote: "가게에 전했어요" },
};
/** 기다림 (DR-90): 글 없이 점 8 x 3 꽃색만 */
export const Waiting: Story = { args: { text: "", waiting: true, waitingLabel: "꽃용이가 답을 쓰는 중" } };
