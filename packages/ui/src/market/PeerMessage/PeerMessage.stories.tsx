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
