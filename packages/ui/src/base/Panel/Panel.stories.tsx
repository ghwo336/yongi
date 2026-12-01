import type { Meta, StoryObj } from "@storybook/react-native";
import { Text } from "react-native";
import { Panel } from "./Panel";

const meta = {
  title: "base/Panel",
  component: Panel,
  args: { tone: "surface", children: <Text>안에 들어가는 것</Text> },
} satisfies Meta<typeof Panel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Surface: Story = { args: { tone: "surface" } };
export const White: Story = { args: { tone: "white" } };
