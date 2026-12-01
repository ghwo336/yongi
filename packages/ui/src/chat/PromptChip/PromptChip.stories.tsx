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
/** 누름 (시안에 눌린 모양이 없어 기본과 같다. 디자인 요청 대상) */
export const Pressed: Story = { args: { icon: "order", text: "점심 늘 먹던 걸로 시켜 줘" } };
