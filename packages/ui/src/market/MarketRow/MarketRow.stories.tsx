import type { Meta, StoryObj } from "@storybook/react-native";
import { MarketRow } from "./MarketRow";

const meta = {
  title: "market/MarketRow",
  component: MarketRow,
  args: {
    photo: { url: "https://example.invalid/a.jpg" },
    title: "에어팟 프로 2세대",
    sub: "보여 줄 가격 95,000원",
    status: { label: "이야기 중", tone: "accent" },
    onPress: () => undefined,
  },
} satisfies Meta<typeof MarketRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithPhoto: Story = {};
/** 사진 없음 (회색 상자에 tag 아이콘) */
export const WithoutPhoto: Story = { args: { photo: undefined } };
export const StatusAccent: Story = {};
export const StatusMuted: Story = { args: { title: "게임기", sub: "보여 줄 가격 180,000원", status: { label: "올려 둠", tone: "muted" } } };
/** 누름 (투명도 0.6: 눌러서 본다) */
export const Pressed: Story = {};
