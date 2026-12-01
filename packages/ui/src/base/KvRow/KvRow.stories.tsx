import type { Meta, StoryObj } from "@storybook/react-native";
import { KvRow } from "./KvRow";

const meta = {
  title: "base/KvRow",
  component: KvRow,
  args: { label: "합계", value: "9,500원", tone: "default", size: "md" },
} satisfies Meta<typeof KvRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
/** 강조 (600) */
export const Strong: Story = { args: { tone: "strong" } };
/** 빨강 */
export const Danger: Story = { args: { tone: "danger" } };
/** 꽃색 (accent) */
export const Accent: Story = { args: { tone: "accent" } };
/** 큰 줄 (lg, 시트) */
export const Large: Story = { args: { size: "lg", label: "한 번에", value: "50,000원까지" } };
/** 동작 있음 */
export const WithAction: Story = {
  args: { size: "lg", label: "한 번에", value: "50,000원까지", action: { label: "바꾸기", onPress: () => undefined } },
};
