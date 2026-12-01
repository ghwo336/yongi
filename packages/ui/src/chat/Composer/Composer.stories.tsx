import type { Meta, StoryObj } from "@storybook/react-native";
import { Composer } from "./Composer";

const meta = {
  title: "chat/Composer",
  component: Composer,
  args: {
    value: "",
    onChange: () => undefined,
    onSubmit: () => undefined,
    placeholder: "꽃용이에게 시키기",
    micLabel: "말로 시키기",
    sendLabel: "보내기",
  },
} satisfies Meta<typeof Composer>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 빈 (마이크) */
export const EmptyWithMic: Story = {};
/** 입력 중 (보내기 버튼) */
export const TypingWithSend: Story = { args: { value: "내일 점심도 늘 먹던 걸로" } };
/** 보내기 막힘 (모양 그대로) */
export const SubmitBlocked: Story = { args: { value: "내일 점심도 늘 먹던 걸로", submitBlocked: true } };
