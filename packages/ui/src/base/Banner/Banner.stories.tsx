import type { Meta, StoryObj } from "@storybook/react-native";
import { Banner } from "./Banner";

const meta = {
  title: "base/Banner",
  component: Banner,
  args: { icon: "offline", text: "인터넷이 끊겼어요. 다시 연결되면 이어서 할게용." },
} satisfies Meta<typeof Banner>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
