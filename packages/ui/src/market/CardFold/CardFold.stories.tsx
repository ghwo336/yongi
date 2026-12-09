import type { Meta, StoryObj } from "@storybook/react-native";
import { CardFold } from "./CardFold";

const meta = {
  title: "market/CardFold",
  component: CardFold,
  args: {
    title: "에어팟 프로 2세대",
    status: "올렸어요 · 95,000원",
    photo: { uri: "https://example.invalid/a.jpg" },
    accessibilityLabel: "에어팟 프로 2세대, 올렸어요, 95,000원",
    onPress: () => undefined,
  },
} satisfies Meta<typeof CardFold>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 올렸어요 (muted) */
export const Listed: Story = {};
/** 찾는 중 (점, 사진 없음은 따로) */
export const Searching: Story = { args: { title: "중고 자전거 구해요", status: "찾는 중", live: true, photo: undefined, accessibilityLabel: "중고 자전거 구해요, 찾는 중" } };
/** 이야기 중 (점) */
export const Talking: Story = { args: { status: "별용이와 이야기 중", live: true, accessibilityLabel: "에어팟 프로 2세대, 별용이와 이야기 중" } };
/** 팔았어요 (good) */
export const Sold: Story = { args: { status: "팔았어요 · 85,000원", tone: "good", accessibilityLabel: "에어팟 프로 2세대, 팔았어요, 85,000원" } };
/** 사진 없음 (tag 아이콘 상자) */
export const WithoutPhoto: Story = { args: { photo: undefined } };
/** 긴 제목 (말줄임) */
export const LongTitle: Story = { args: { title: "에어팟 프로 2세대 맥세이프 충전 케이스 포함 풀박스 거의 새것", accessibilityLabel: "에어팟 프로 2세대 맥세이프 충전 케이스 포함 풀박스 거의 새것, 올렸어요, 95,000원" } };
/** 누르는 동안 (덮개 6%, 모서리 16 안에만) */
export const Pressed: Story = { args: { pressed: true } };
