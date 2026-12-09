import type { Meta, StoryObj } from "@storybook/react-native";
import { PromptChip } from "./PromptChip";

const meta = {
  title: "chat/PromptChip",
  component: PromptChip,
  args: { icon: "reserve", text: "금요일 저녁 4명 고깃집 잡아 줘", onPress: () => undefined },
} satisfies Meta<typeof PromptChip>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
/** 둘째 문장 (누름 0.97은 시험과 PressStates 보드로 본다) */
export const Pressed: Story = { args: { icon: "order", text: "점심 늘 먹던 걸로 시켜 줘" } };
