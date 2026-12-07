import type { Meta, StoryObj } from "@storybook/react-native";
import { StackedRow } from "./StackedRow";

const meta = {
  title: "base/StackedRow",
  component: StackedRow,
  args: { label: "지워지는 것", value: "대화, 심부름 내역, 연결된 서비스, 알림 설정", tone: "default" },
} satisfies Meta<typeof StackedRow>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 값 + 회색 덧글 (ConnectionSheet) */
export const WithNote: Story = { args: { label: "쓰는 것", value: "일정 만들기", note: "(쓸 때마다 물어봐요)" } };
export const Default: Story = {};
export const MultiLine: Story = {
  args: { label: "남는 것", value: "마루 체인에 남은 결제 기록\n(누구도 지울 수 없어요)" },
};
