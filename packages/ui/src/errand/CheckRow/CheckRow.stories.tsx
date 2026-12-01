import type { Meta, StoryObj } from "@storybook/react-native";
import { CheckRow } from "./CheckRow";

const meta = {
  title: "errand/CheckRow",
  component: CheckRow,
  args: { state: "pass", text: "가게가 받음", a11yPrefix: "확인됨" },
} satisfies Meta<typeof CheckRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Pass: Story = {};
export const Wait: Story = { args: { state: "wait", text: "만드는 중", a11yPrefix: "기다리는 중" } };
/** 아직: 상자 없이 빈 원과 회색 글 (OrderLive) */
export const Todo: Story = { args: { state: "todo", text: "배달 출발", a11yPrefix: "아직" } };
