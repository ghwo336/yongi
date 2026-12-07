import { View } from "react-native";
import type { Meta, StoryObj } from "@storybook/react-native";
import { color } from "../../tokens";
import { NoteListRow } from "./NoteListRow";

const meta = {
  title: "notes/NoteListRow",
  component: NoteListRow,
  args: { icon: "person", title: "나", sub: "12월 6일에 고침", value: "문서 3개", onPress: () => undefined },
  decorators: [
    (Story) => (
      <View style={{ padding: 20 }}>
        <View style={{ backgroundColor: color.surface, borderRadius: 20, paddingHorizontal: 16 }}>
          <Story />
        </View>
      </View>
    ),
  ],
} satisfies Meta<typeof NoteListRow>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 아이콘 있음 (가지) */
export const WithIcon: Story = {};
/** 아이콘 없음 (문서) */
export const WithoutIcon: Story = { args: { icon: undefined, title: "엄마", sub: "생신 3월 2일, 꽃 좋아함, 저녁 통화", value: undefined } };
/** 출처 (icon=chat) */
export const Source: Story = { args: { icon: "chat", title: "12월 4일 대화에서", sub: "생신, 지난 선물", value: undefined } };
/** 마지막 줄 (선 없음) */
export const Last: Story = { args: { last: true } };
/** 누르는 중 (0.6): 시안에 눌린 모양이 없어 투명도만. 하네스에서 눌러 본다 */
export const Pressed: Story = {};
export const Disabled: Story = { args: { disabled: true } };
