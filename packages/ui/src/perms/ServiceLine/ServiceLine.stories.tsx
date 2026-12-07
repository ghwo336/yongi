import type { Meta, StoryObj } from "@storybook/react-native";
import { ServiceLine } from "./ServiceLine";

const meta = {
  title: "perms/ServiceLine",
  component: ServiceLine,
  args: { icon: "mail", name: "Gmail", line: "읽기만: 메일 제목, 보낸 사람, 확인 메일 본문" },
} satisfies Meta<typeof ServiceLine>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
