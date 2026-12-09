import type { Meta, StoryObj } from "@storybook/react-native";
import { ChoiceRow } from "./ChoiceRow";

const meta = {
  title: "errand/ChoiceRow",
  component: ChoiceRow,
  args: { label: "일반실", price: "59,800원", note: "자리 많음", selected: true, onPress: () => undefined },
} satisfies Meta<typeof ChoiceRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Selected: Story = {};
export const NotSelected: Story = { args: { selected: false, label: "특실", price: "83,700원", note: "3석 남음" } };
export const NoNote: Story = { args: { selected: false, note: undefined } };
export const Disabled: Story = { args: { selected: false, disabled: true, note: "매진" } };
export const SoldOut: Story = { args: { selected: false, label: "특실", price: "83,700원", note: "매진", soldOut: { value: "매진", hint: "고를 수 없음" } } };
