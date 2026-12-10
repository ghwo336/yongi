import type { Meta, StoryObj } from "@storybook/react-native";
import { FactNote } from "./FactNote";

const meta = {
  title: "base/FactNote",
  component: FactNote,
  args: { text: "주문 서비스 권한 안이에요", size: 12, tone: "muted" },
} satisfies Meta<typeof FactNote>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithIcon: Story = { args: { icon: "shield" } };
export const WithoutIcon: Story = {};
export const Muted: Story = { args: { icon: "info", tone: "muted" } };
/** DR-66 두 꼴: 한 줄 안내는 아이콘 13 + 사이 6 (Confirm, Cancel 보드) */
export const SingleLine: Story = { args: { icon: "shield", text: "마루 체인이 한도를 지켜요" } };
/** DR-66 두 꼴: 여러 줄은 글 줄 높이 18, 아이콘 14 + 사이 8, 아이콘은 첫 줄에 맞춤 (Wallet, Alerts 보드) */
export const MultiLine: Story = {
  args: { icon: "shield", multiline: true, text: "용이가 쓸 수 있는 돈은 앱이 아니라 마루 체인이 한도로 지켜요. 한도를 넘으면 결제가 거절돼요." },
};
/** 두 줄로 넘어가는 짧은 안내 (DevAnswers1210 건네기 전 받았어): 줄 높이 17, 아이콘 13은 첫 줄에 맞춤 */
export const Wrap: Story = {
  args: { icon: "info", wrap: true, text: '별용이가 아직 "건넸어"를 누르지 않았어요. 누르면 알려 드릴게요. 돈은 그대로 맡겨 둬요' },
};
export const Ink: Story = { args: { icon: "info", tone: "ink" } };
