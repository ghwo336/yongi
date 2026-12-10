import type { Meta, StoryObj } from "@storybook/react-native";
import { SendNote } from "./SendNote";

const meta = {
  title: "chat/SendNote",
  component: SendNote,
  args: { kind: "stopped", label: "멈췄어요" },
} satisfies Meta<typeof SendNote>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 멈췄어요 */
export const Stopped: Story = {};
/** 닫힌 물음에 답함 (DR-105): 같은 muted 한 줄, 빨강 아님, 다시 보내기 없음 */
export const ClosedQuestion: Story = { args: { kind: "stopped", label: "이미 닫힌 물음이라 전하지 못했어요" } };
/** 답을 받지 못했어요 · 다시 보내기 */
export const Failed: Story = { args: { kind: "failed", label: "답을 받지 못했어요", retryLabel: "다시 보내기", onRetry: () => undefined } };
/** 다시 보내기 비활성 (끊김) */
export const FailedDisabled: Story = { args: { kind: "failed", label: "답을 받지 못했어요", retryLabel: "다시 보내기", onRetry: () => undefined, disabled: true } };
/** 같은 거절: 이유 + 고쳐 쓰기 (DR-94) */
export const Fix: Story = { args: { kind: "fix", label: "말이 너무 길어요. 2,000자까지 보낼 수 있어요", fixLabel: "고쳐 쓰기", onFix: () => undefined } };
/** 다시 보내기 누름: 글자 버튼이라 누르는 동안 투명도 0.6 (DR-94). 하네스에서 눌러 본다 */
export const FailedPressed: Story = { args: { ...Failed.args } as never };
/** 고쳐 쓰기 누름: 같은 0.6. 하네스에서 눌러 본다 */
export const FixPressed: Story = { args: { ...Fix.args } as never };
