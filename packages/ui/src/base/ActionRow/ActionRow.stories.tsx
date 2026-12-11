import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { ActionRow } from "./ActionRow";

/** 부품 문서 "상태" 전부: 기본, 누르는 동안, 설명 두 줄, 꺼짐 (MarketWithdrawStates 6번 타일 글) */
const meta = {
  title: "base/ActionRow",
  component: ActionRow,
  args: { icon: "reserve", title: "다시 잡기", sub: "꽃용이가 별용이와 새 날을 맞춰요. 돈은 그대로 맡겨 둬요", onPress: () => undefined },
  decorators: [(Story) => <View style={{ width: 300 }}>{Story()}</View>],
} satisfies Meta<typeof ActionRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
/** 누르는 동안: 덮개 6%가 모서리 14 안 */
export const Pressed: Story = { args: { held: true } };
/** 설명 두 줄 (낱말 줄바꿈) */
export const TwoLineSub: Story = { args: { icon: "repeat", title: "거래 접기", sub: "별용이에게 85,000원을 모두 돌려줘요. 맡겨 둔 돈은 바로 돌아가요" } };
/** 꺼짐: 투명도 0.4, 누름 없음 */
export const Disabled: Story = { args: { disabled: true } };
/** 시트 안 두 줄 (사이 12) */
export const Pair: Story = {
  render: () => (
    <View style={{ gap: 12 }}>
      <ActionRow icon="reserve" title="다시 잡기" sub="꽃용이가 별용이와 새 날을 맞춰요. 돈은 그대로 맡겨 둬요" onPress={() => undefined} />
      <ActionRow icon="repeat" title="거래 접기" sub="별용이에게 85,000원을 모두 돌려줘요" onPress={() => undefined} />
    </View>
  ),
};
