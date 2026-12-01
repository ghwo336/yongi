import type { Meta, StoryObj } from "@storybook/react-native";
import { AmountField } from "./AmountField";

const meta = {
  title: "base/AmountField",
  component: AmountField,
  args: { label: "한 번에 쓸 돈", value: 50000n, onChange: () => undefined },
} satisfies Meta<typeof AmountField>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 칸형 */
export const FieldVariant: Story = { args: { variant: "field", help: "지금까지 20,000원 씀" } };
/** 큰 밑줄형 */
export const Hero: Story = { args: { variant: "hero", label: "받을 금액" } };
/** 오류 (InputError 보드) */
export const WithError: Story = {
  args: { value: 200000n, error: "한 번에 쓸 돈은 합쳐서 쓸 돈보다 클 수 없어요" },
};
