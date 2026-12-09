import type { Meta, StoryObj } from "@storybook/react-native";
import { Text, View } from "react-native";
import { CardFlash } from "./CardFlash";

const meta = {
  title: "chat/CardFlash",
  component: CardFlash,
  args: { on: false, children: null },
  render: (args) => (
    <View style={{ width: 320 }}>
      <CardFlash {...args}>
        <View style={{ borderRadius: 20, borderWidth: 1, borderColor: "#E6E8EB", padding: 18, gap: 8 }}>
          <Text style={{ fontSize: 15 }}>가격이 맞았어요. 이대로 거래를 시작할까요?</Text>
        </View>
      </CardFlash>
    </View>
  ),
} satisfies Meta<typeof CardFlash>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 평소: 테두리 없음 */
export const Off: Story = {};
/** 확인하러 가기로 온 1초: 꽃색 테두리 2 (모서리 20) */
export const On: Story = { args: { on: true } };
