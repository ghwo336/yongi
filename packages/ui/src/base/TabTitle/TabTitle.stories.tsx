import type { Meta, StoryObj } from "@storybook/react-native";
import { PillButton } from "../PillButton";
import { TabTitle } from "./TabTitle";

const meta = { title: "base/TabTitle", component: TabTitle, args: { title: "내 권한" } } satisfies Meta<typeof TabTitle>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithoutRight: Story = { args: { title: "심부름" } };
export const WithRightButton: Story = {
  args: { right: <PillButton label="모두 멈추기" kind="secondary" size="sm" onPress={() => undefined} /> },
};
