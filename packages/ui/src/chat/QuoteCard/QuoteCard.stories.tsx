import type { Meta, StoryObj } from "@storybook/react-native";
import { QuoteCard } from "./QuoteCard";

const meta = {
  title: "chat/QuoteCard",
  component: QuoteCard,
  args: {
    head: "별용이가 물어봤어요 · 에어팟 프로 2세대",
    peerSpecies: "star",
    text: "혹시 정품 영수증도 같이 주실 수 있나요?",
    replyLabel: "답하기",
    onReply: () => undefined,
  },
} satisfies Meta<typeof QuoteCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 물음 받음 (답하기, AskSellerQuote 보드) */
export const Asked: Story = {};
/** 긴 물음 (300자에서 자른다) */
export const Long: Story = { args: { text: "혹시 정품 영수증도 같이 주실 수 있나요? 박스와 충전 케이블, 이어팁 여분도 그대로 있는지 궁금해요. ".repeat(8) } };
/** 답함 (버튼 자리가 체크 줄, DevAnswers1209f 첫 타일. 다른 기기에서 답해도 같다) */
export const Answered: Story = { args: { status: "answered", statusLabel: "답을 별용이에게 전했어요" } };
/** 닫힘 (기한이 지남: clock 13 + 물음이 닫혔어요, DevAnswers1210 첫 타일). 답하기 없음, 본문 그대로 */
export const Closed: Story = { args: { status: "closed", statusLabel: "물음이 닫혔어요. 답하지 않아도 돼요" } };
/** 다른 종의 얼굴 */
export const OtherSpecies: Story = { args: { peerSpecies: "forest", head: "초록용이가 물어봤어요 · 에어팟 프로 2세대" } };
