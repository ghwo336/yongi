import type { Meta, StoryObj } from "@storybook/react-native";
import { HandoffBar } from "./HandoffBar";

const meta = {
  title: "call/HandoffBar",
  component: HandoffBar,
  args: { label: "상담원이 본인을 찾으면", button: "내가 받을래", onPress: () => undefined },
} satisfies Meta<typeof HandoffBar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Busy: Story = { args: { busy: true } };
/** 비활성 (끊김) */
export const Disabled: Story = { args: { disabled: true } };
