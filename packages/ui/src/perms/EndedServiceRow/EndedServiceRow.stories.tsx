import type { Meta, StoryObj } from "@storybook/react-native";
import { EndedServiceRow } from "./EndedServiceRow";

const meta = {
  title: "perms/EndedServiceRow",
  component: EndedServiceRow,
  args: { text: "쇼핑 서비스, 11월 28일에 끝남", renewLabel: "다시 받기", onRenew: () => undefined },
} satisfies Meta<typeof EndedServiceRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
