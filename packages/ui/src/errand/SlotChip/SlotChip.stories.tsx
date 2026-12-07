import type { Meta, StoryObj } from "@storybook/react-native";
import { SlotChip } from "./SlotChip";

const meta = {
  title: "errand/SlotChip",
  component: SlotChip,
  args: { label: "7:00", selected: true, onPress: () => undefined },
} satisfies Meta<typeof SlotChip>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Selected: Story = {};
export const NotSelected: Story = { args: { selected: false, label: "7:30" } };
export const Disabled: Story = { args: { selected: false, disabled: true, label: "8:00" } };
