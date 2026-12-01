import type { Meta, StoryObj } from "@storybook/react-native";
import { StepTimeline } from "./StepTimeline";

const meta = {
  title: "errand/StepTimeline",
  component: StepTimeline,
  args: {
    steps: [
      { label: "쓸 돈 정함", at: "오후 5:24", state: "done" },
      { label: "보증금 20,000원 보냄", at: "오후 5:24", state: "done" },
      { label: "가게가 확인함", at: "오후 5:31", state: "now" },
      { label: "방문", at: "12월 4일 저녁 7시", state: "todo" },
    ],
  },
} satisfies Meta<typeof StepTimeline>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 끝남, 지금, 아직이 한 목록에 다 있다 (Detail 보드) */
export const Default: Story = {};
export const DoneOnly: Story = {
  args: {
    steps: [
      { label: "쓸 돈 정함", at: "오후 5:24", state: "done" },
      { label: "도착", at: "오후 5:50", state: "done" },
    ],
  },
};
export const NowOnly: Story = { args: { steps: [{ label: "가게가 확인하는 중", state: "now" }] } };
export const TodoOnly: Story = {
  args: {
    steps: [
      { label: "배달 출발", state: "todo" },
      { label: "도착", state: "todo" },
    ],
  },
};
