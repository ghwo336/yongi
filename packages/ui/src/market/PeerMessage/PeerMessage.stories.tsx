import type { Meta, StoryObj } from "@storybook/react-native";
import { PeerMessage } from "./PeerMessage";

const meta = {
  title: "market/PeerMessage",
  component: PeerMessage,
  args: { from: "theirs", text: "정품 맞나요? 상자에 일련번호 있어요?", name: "별용이", mineSpecies: "flower", theirsSpecies: "star" },
} satisfies Meta<typeof PeerMessage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Theirs: Story = {};
export const Mine: Story = { args: { from: "mine", text: "네, 정품이에요.", name: "꽃용이" } };
/** 이름 있음 (묶음 첫 줄) */
export const WithName: Story = { args: { name: "별용이" } };
/** 이름 없음 */
export const WithoutName: Story = { args: { name: undefined } };
/** 이야기 화면 크기 (15/22) */
export const Full: Story = { args: { size: "full" } };
export const FullMine: Story = { args: { size: "full", from: "mine", text: "네, 정품이에요. 상자에 일련번호 있어요.", name: "꽃용이" } };
/** 흥정 말의 제시가 칩 (DR-109, PeerHaggle 보드) */
export const Offer: Story = { args: { size: "full", text: "그럼 85,000원이면 바로 살게요.", offer: { price: "85,000원" } } };
/** 지난 제시 (투명도 0.5) */
export const OfferPast: Story = { args: { size: "full", from: "mine", name: "꽃용이", text: "정품이고 상태가 좋아서 90,000원은 받고 싶어요.", offer: { price: "90,000원", past: true } } };
