import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { Text } from "../Text";
import { ListGroup } from "../base/ListGroup";
import { Icon } from "../base/Icon";
import { PressableRow } from "./PressableRow";
import { color } from "../tokens";

/**
 * PressStates 보드 (DR-91, DR-92) "둥근 줄의 덮개": 덮개는 눌린 줄의 모양 안에만 그린다.
 * 눌린 모양을 붙들어 두려고 줄에 `held`를 준다 (하네스 전용).
 */
const meta = {
  title: "press/PressStates",
  decorators: [(Story) => <View style={{ padding: 18, backgroundColor: color.bg, gap: 10 }}>{Story()}</View>],
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const noop = () => undefined;
const rows = (held: number | undefined, count: number) => (
  <ListGroup>
    {Array.from({ length: count }, (_, index) => (
      <PressableRow key={index} held={held === index} onPress={noop} style={{ minHeight: 52, flexDirection: "row", alignItems: "center", gap: 12 }}>
        <Icon name="tag" size={20} color="ink" />
        <Text style={{ flexGrow: 1 }}>중고 거래</Text>
        <Text style={{ color: color.muted }}>파는 중 2</Text>
      </PressableRow>
    ))}
  </ListGroup>
);

/** 첫 줄 누름: 위 두 모서리가 묶음 모서리 */
export const FirstRow: Story = { render: () => <View testID="press-first">{rows(0, 3)}<Text>첫 줄 누름: 위 모서리</Text></View> };
/** 끝 줄 누름: 아래 두 모서리가 묶음 모서리 */
export const LastRow: Story = { render: () => <View testID="press-last">{rows(2, 3)}<Text>끝 줄 누름: 아래 모서리</Text></View> };
/** 한 줄뿐: 네 모서리 모두 */
export const SingleRow: Story = { render: () => <View testID="press-single">{rows(0, 1)}<Text>한 줄뿐: 네 모서리</Text></View> };
/** 가운데 줄 누름: 네모 */
export const MiddleRow: Story = { render: () => <View testID="press-middle">{rows(1, 3)}<Text>가운데 줄 누름: 네모</Text></View> };
