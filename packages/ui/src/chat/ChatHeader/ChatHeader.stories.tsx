import type { Meta, StoryObj } from "@storybook/react-native";
import { ChatHeader } from "./ChatHeader";

const meta = {
  title: "chat/ChatHeader",
  component: ChatHeader,
  args: { name: "꽃용이", species: "flower", menuLabel: "메뉴", onMenu: () => undefined },
} satisfies Meta<typeof ChatHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
