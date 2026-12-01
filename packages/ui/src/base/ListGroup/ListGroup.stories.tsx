import type { Meta, StoryObj } from "@storybook/react-native";
import { Text } from "react-native";
import { ListGroup } from "./ListGroup";

const meta = {
  title: "base/ListGroup",
  component: ListGroup,
  args: {
    children: [<Text key="a">첫째 행</Text>, <Text key="b">둘째 행</Text>, <Text key="c">셋째 행</Text>],
  },
} satisfies Meta<typeof ListGroup>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 행 2개 이상 */
export const TwoOrMoreRows: Story = {};
