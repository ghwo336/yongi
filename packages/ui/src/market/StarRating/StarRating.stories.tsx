import type { Meta, StoryObj } from "@storybook/react-native";
import { StarRating } from "./StarRating";

const meta = {
  title: "market/StarRating",
  component: StarRating,
  args: { value: 0, onRate: () => undefined, starLabel: (n) => `별 ${n}개` },
} satisfies Meta<typeof StarRating>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = { args: { value: 0 } };
export const Filled1: Story = { args: { value: 1 } };
export const Filled2: Story = { args: { value: 2 } };
export const Filled3: Story = { args: { value: 3 } };
export const Filled4: Story = { args: { value: 4 } };
export const Filled5: Story = { args: { value: 5 } };
/** 보내는 중, 씀 (비활성) */
export const Disabled: Story = { args: { value: 4, disabled: true } };
/** 거래 상세 별점 묶음용 (별 26, 사이 14) */
export const Compact: Story = { args: { value: 0, compact: true } };
