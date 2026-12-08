import type { Meta, StoryObj } from "@storybook/react-native";
import { Text } from "react-native";
import { SheetFail, SheetLoading } from "../SheetState";
import { Sheet } from "./Sheet";

const meta = {
  title: "base/Sheet",
  component: Sheet,
  args: { onClose: () => undefined, children: <Text>시트 안쪽</Text> },
} satisfies Meta<typeof Sheet>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 열림 */
export const Open: Story = {};
/** 열림, 안이 불러오는 중 */
export const Loading: Story = { args: { children: <SheetLoading label="불러오는 중" /> } };
/** 열림, 안이 실패 */
export const Failed: Story = { args: { children: <SheetFail label="못 불러왔어요" retryLabel="다시 시도" onRetry={() => undefined} /> } };
