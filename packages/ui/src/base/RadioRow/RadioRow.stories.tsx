import type { Meta, StoryObj } from "@storybook/react-native";
import { RadioRow } from "./RadioRow";

const meta = {
  title: "base/RadioRow",
  component: RadioRow,
  args: { label: "설명과 달라요", selected: true, onPress: () => undefined },
} satisfies Meta<typeof RadioRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Selected: Story = { args: { selected: true } };
export const NotSelected: Story = { args: { selected: false, label: "고장 났어요" } };
export const Disabled: Story = { args: { selected: false, disabled: true } };
