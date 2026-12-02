import type { Meta, StoryObj } from "@storybook/react-native";
import { ShareToggle } from "./ShareToggle";

const meta = {
  title: "call/ShareToggle",
  component: ShareToggle,
  args: { label: "예약번호", value: true, onChange: () => undefined },
} satisfies Meta<typeof ShareToggle>;

export default meta;
type Story = StoryObj<typeof meta>;

export const On: Story = { args: { value: true } };
export const Off: Story = { args: { value: false } };
