import type { Meta, StoryObj } from "@storybook/react-native";
import { OptionCheckRow } from "./OptionCheckRow";

const meta = {
  title: "errand/OptionCheckRow",
  component: OptionCheckRow,
  args: { label: "곱빼기", price: "+1,000원", checked: true, onPress: () => undefined },
} satisfies Meta<typeof OptionCheckRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Checked: Story = {};
export const Unchecked: Story = { args: { checked: false, label: "계란후라이" } };
export const SoldOut: Story = { args: { checked: false, label: "치즈", soldOut: { value: "매진", hint: "고를 수 없음" } } };
export const LastRow: Story = { args: { checked: false, label: "국물 추가", price: "+500원", divider: false } };
