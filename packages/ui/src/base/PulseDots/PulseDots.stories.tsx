import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { color } from "../../tokens";
import { PulseDots } from "./PulseDots";

const meta = {
  title: "base/PulseDots",
  component: PulseDots,
  args: { size: 8, count: 3, tone: "accent", animate: true },
} satisfies Meta<typeof PulseDots>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 8 x 3 꽃색 (파우치 대기) */
export const Size8x3Accent: Story = {};
/** 8 x 3 회색 (시트 안 불러오는 중) */
export const Size8x3Muted: Story = { args: { tone: "muted" } };
/** 6 x 1 꽃색 (진행 카드 시간 옆) */
export const Size6x1Accent: Story = { args: { size: 6, count: 1 } };
/** 6 x 3 회색 (사진 칸 올리는 중) */
export const Size6x3Muted: Story = { args: { size: 6, count: 3, tone: "muted" } };
/** 4 x 3 회색 (기다리는 줄) */
export const Size4x3Muted: Story = { args: { size: 4, count: 3, tone: "muted" } };
/** 4 x 3 ink (저장 중, TopBar rightAction) */
export const Size4x3Ink: Story = { args: { size: 4, count: 3, tone: "ink" } };
/** 8 x 3 흰 점 (검정 바탕, 용이 소개 영상 불러오는 중, DR-113) */
export const Size8x3Inverse: Story = { args: { tone: "inverse" }, render: (args) => <View style={{ padding: 16, backgroundColor: color.black }}><PulseDots {...args} /></View> };
/** 정지 */
export const Still: Story = { args: { animate: false } };
