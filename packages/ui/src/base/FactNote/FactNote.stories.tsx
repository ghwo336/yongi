import type { Meta, StoryObj } from "@storybook/react-native";
import { FactNote } from "./FactNote";

const meta = {
  title: "base/FactNote",
  component: FactNote,
  args: { text: "주문 서비스 권한 안이에요", size: 12, tone: "muted" },
} satisfies Meta<typeof FactNote>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithIcon: Story = { args: { icon: "shield" } };
export const WithoutIcon: Story = {};
export const Muted: Story = { args: { icon: "info", tone: "muted" } };
export const Ink: Story = { args: { icon: "info", tone: "ink" } };
