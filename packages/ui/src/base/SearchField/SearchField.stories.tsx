import { View } from "react-native";
import type { Meta, StoryObj } from "@storybook/react-native";
import { SearchField } from "./SearchField";

const meta = {
  title: "base/SearchField",
  component: SearchField,
  args: { value: "", placeholder: "노트에서 찾기", onChangeText: () => undefined },
  decorators: [
    (Story) => (
      <View style={{ padding: 20 }}>
        <Story />
      </View>
    ),
  ],
} satisfies Meta<typeof SearchField>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 쉬는 때 (안내 글) */
export const Resting: Story = {};
/** 초점 (글 있음). 하네스에서는 칸에 바로 초점이 간다 */
export const Focused: Story = { args: { value: "엄마", autoFocus: true } };
/** 누르기만 (NotesHome: 입력 없이 누르면 찾기 화면으로) */
export const PressOnly: Story = { args: { onPress: () => undefined } };
/** 누르는 동안 (0.6): 시안에 눌린 모양이 없어 투명도만. 하네스에서 눌러 본다 */
export const Pressed: Story = { args: { onPress: () => undefined } };
