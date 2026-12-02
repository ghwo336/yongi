import type { Meta, StoryObj } from "@storybook/react-native";
import { YongiProfile } from "./YongiProfile";

const meta = {
  title: "yongi/YongiProfile",
  component: YongiProfile,
  args: { species: "flower", name: "꽃용이", line: "호재님 심부름 23번 다녀왔어용" },
} satisfies Meta<typeof YongiProfile>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
