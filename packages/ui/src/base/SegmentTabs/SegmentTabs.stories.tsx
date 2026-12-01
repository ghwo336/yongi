import type { Meta, StoryObj } from "@storybook/react-native";
import { SegmentTabs } from "./SegmentTabs";

const items = [
  { key: "all", label: "전체" },
  { key: "doing", label: "하는 중" },
  { key: "done", label: "다녀옴" },
  { key: "failed", label: "못 감" },
];

const meta = {
  title: "base/SegmentTabs",
  component: SegmentTabs,
  args: { items, active: "all", onChange: () => undefined },
} satisfies Meta<typeof SegmentTabs>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 탭마다 활성 */
export const ActiveAll: Story = { args: { active: "all" } };
export const ActiveDoing: Story = { args: { active: "doing" } };
export const ActiveDone: Story = { args: { active: "done" } };
export const ActiveFailed: Story = { args: { active: "failed" } };
