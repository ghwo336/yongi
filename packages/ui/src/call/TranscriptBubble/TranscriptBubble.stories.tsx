import type { Meta, StoryObj } from "@storybook/react-native";
import { TranscriptBubble } from "./TranscriptBubble";

const meta = {
  title: "call/TranscriptBubble",
  component: TranscriptBubble,
  args: { side: "yongi", text: "와인 한 병 가져가도 될까요?", speakerLabel: "꽃용이" },
} satisfies Meta<typeof TranscriptBubble>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ShortYongi: Story = {};
export const ShortOther: Story = { args: { side: "other", text: "네, 말씀하세요.", speakerLabel: "상대" } };
export const Long: Story = {
  args: { text: "안녕하세요, 호재님 대신 전화드린 AI 비서 꽃용이예요. 금요일 예약 건으로 여쭤볼 게 있어요. [예약번호] 확인 부탁드려요." },
};
export const LongOther: Story = {
  args: { side: "other", speakerLabel: "상대", text: "네, 금요일 저녁 7시 4명으로 잡혀 있고요, 보증금은 따로 안 받아요. 늦으시면 미리 전화 주세요." },
};
