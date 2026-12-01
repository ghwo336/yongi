import type { Meta, StoryObj } from "@storybook/react-native";
import { YongiChip } from "./YongiChip";

const meta = {
  title: "yongi/YongiChip",
  component: YongiChip,
  args: { text: "한 번만 하면 돼용", species: "flower" },
} satisfies Meta<typeof YongiChip>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
