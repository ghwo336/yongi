import type { Meta, StoryObj } from "@storybook/react-native";
import { OfflineLine } from "./OfflineLine";

const meta = {
  title: "errand/OfflineLine",
  component: OfflineLine,
  args: { text: "값은 마루 체인에 안전하게 묶여 있어요" },
} satisfies Meta<typeof OfflineLine>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Market: Story = {};
export const Call: Story = { args: { text: "인터넷이 끊겼어요. 다시 연결되면 이어서 할게용." } };
