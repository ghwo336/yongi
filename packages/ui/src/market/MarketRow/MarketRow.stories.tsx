import type { Meta, StoryObj } from "@storybook/react-native";
import { MarketRow } from "./MarketRow";

const meta = {
  title: "market/MarketRow",
  component: MarketRow,
  args: {
    photo: { url: "https://example.invalid/a.jpg" },
    title: "에어팟 프로 2세대",
    sub: "합정역 · 95,000원",
    status: { label: "이야기 중", tone: "muted" },
    onPress: () => undefined,
  },
} satisfies Meta<typeof MarketRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithPhoto: Story = {};
/** 사진 없음 (회색 상자에 tag 아이콘) */
export const WithoutPhoto: Story = { args: { photo: undefined } };
/** 이야기 중도 회색 */
export const StatusTalking: Story = {};
export const StatusMuted: Story = { args: { title: "게임기", sub: "합정역 · 180,000원", status: { label: "올려 둠", tone: "muted" } } };
/** 누름 (줄 전체 덮개 6%: 눌러서 본다) */
export const Pressed: Story = {};
