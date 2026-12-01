import type { Meta, StoryObj } from "@storybook/react-native";
import { YongiNotice } from "./YongiNotice";

const noop = () => {};

const meta = {
  title: "yongi/YongiNotice",
  component: YongiNotice,
  args: {
    species: "flower",
    title: "아직 다녀온 심부름이 없어용",
    desc: "대화에서 처음 시켜 보세요",
    action: { label: "시키러 가기", onPress: noop },
  },
} satisfies Meta<typeof YongiNotice>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 빈 상태: 테두리 없음, 회색 원 */
export const Empty: Story = {};
/** 설명과 버튼 없는 빈 상태 (ErrandsTabEmpty 보드) */
export const EmptyTitleOnly: Story = { args: { title: "지금 다녀오는 심부름이 없어용", desc: undefined, action: undefined } };
/** 멈춤: 테두리 1.5, 모서리 22, 용이 흐림 */
export const Paused: Story = {
  args: { framed: true, dim: true, title: "꽃용이가 쉬는 중이에용", desc: "깨우기 전까지 아무 데도 돈을 안 써요.", action: { label: "다시 깨우기", onPress: noop } },
};
/** 글자 버튼 하나 더 (PausedHalf 보드) */
export const PausedWithSecondary: Story = {
  args: {
    framed: true,
    dim: true,
    title: "앱에서는 멈췄어요",
    desc: "마루 체인에서도 멈추려면 파우치에서 한 번 승인해 주세요.",
    action: { label: "파우치로 마저 멈추기", onPress: noop },
    secondary: { label: "다시 켜기", onPress: noop },
  },
};
export const Busy: Story = { args: { action: { label: "시키러 가기", onPress: noop, busy: true } } };
