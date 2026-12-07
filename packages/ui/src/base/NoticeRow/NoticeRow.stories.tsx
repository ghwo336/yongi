import type { Meta, StoryObj } from "@storybook/react-native";
import { NoticeRow } from "./NoticeRow";

const meta = {
  title: "base/NoticeRow",
  component: NoticeRow,
  args: { text: "기기 설정에서 알림이 꺼져 있어요", actionLabel: "설정 열기", onAction: () => {} },
} satisfies Meta<typeof NoticeRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
