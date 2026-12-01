import type { Meta, StoryObj } from "@storybook/react-native";
import { Text } from "react-native";
import { SignWait } from "./SignWait";

const meta = {
  title: "yongi/SignWait",
  component: SignWait,
  args: {
    species: "flower",
    title: "파우치에서 로그인해 주세요",
    desc: "패스키로 로그인하면 바로 돌아와요.\n비밀번호는 필요 없어요.",
  },
} satisfies Meta<typeof SignWait>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 설명 아래 점 (children 없음) */
export const DotsUnderDesc: Story = {};
/** 요약 카드 아래 점 (children 있음) */
export const DotsUnderSummary: Story = {
  args: { desc: undefined, children: <Text>요약 카드 자리</Text> },
};
