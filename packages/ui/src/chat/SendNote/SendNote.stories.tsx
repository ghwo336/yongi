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
/** 답을 받지 못했어요 · 다시 보내기 */
export const Failed: Story = { args: { kind: "failed", label: "답을 받지 못했어요", retryLabel: "다시 보내기", onRetry: () => undefined } };
/** 다시 보내기 비활성 (끊김) */
export const FailedDisabled: Story = { args: { kind: "failed", label: "답을 받지 못했어요", retryLabel: "다시 보내기", onRetry: () => undefined, disabled: true } };
