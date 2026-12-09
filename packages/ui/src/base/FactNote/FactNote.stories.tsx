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
export const Ink: Story = { args: { icon: "info", tone: "ink" } };
