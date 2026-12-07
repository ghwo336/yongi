import type { Meta, StoryObj } from "@storybook/react-native";
import { TopBar } from "./TopBar";

const meta = {
  title: "base/TopBar",
  component: TopBar,
  args: { onBack: () => undefined, backLabel: "뒤로" },
} satisfies Meta<typeof TopBar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithTitle: Story = { args: { title: "알림" } };
export const WithoutTitle: Story = {};
/** 뒤로 버튼 없음 (게이트로 바로 온 Pick) */
export const WithoutBack: Story = { args: { onBack: undefined } };
/** 글자 버튼 둘 (NoteEdit): 그만 / 고치기 / 저장 */
export const ActionButtons: Story = {
  args: { onBack: undefined, title: "고치기", leftAction: { label: "그만", onPress: () => undefined }, rightAction: { label: "저장", onPress: () => undefined } },
};
/** 저장 중 (글 0.7, 누를 수 없음) */
export const ActionBusy: Story = {
  args: { onBack: undefined, title: "고치기", leftAction: { label: "그만", onPress: () => undefined }, rightAction: { label: "저장", onPress: () => undefined, busy: true } },
};
/** 비활성 (빈 글) */
export const ActionDisabled: Story = {
  args: { onBack: undefined, title: "고치기", leftAction: { label: "그만", onPress: () => undefined }, rightAction: { label: "저장", onPress: () => undefined, disabled: true } },
};
