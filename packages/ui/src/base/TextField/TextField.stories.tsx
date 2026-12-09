import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { TextField } from "./TextField";

const meta = {
  title: "base/TextField",
  component: TextField,
  args: { label: "이름", value: "꽃용이", onChangeText: () => undefined },
} satisfies Meta<typeof TextField>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
/** 초점 (DR-66): 테두리 1.5 ink + 흰 바탕, 그림자 없음. 글 16 */
export const Focused: Story = { args: { autoFocus: true } };
/** 날짜 고르기 (시안에 고르는 모양이 없어 글 칸과 같다. 디자인 요청 대상) */
export const DatePick: Story = { args: { label: "끝나는 날", value: "12월 7일까지", kind: "date" } };
export const WithError: Story = {
  args: { label: "한 번에 쓸 돈", value: "200,000원", error: "한 번에 쓸 돈은 합쳐서 쓸 돈보다 클 수 없어요" },
};
export const WithHelp: Story = { args: { label: "합쳐서 쓸 돈", value: "150,000원", help: "지금까지 20,000원 씀" } };
export const Multiline: Story = {
  args: { label: "자세히 적어 주세요", value: "", multiline: true, placeholder: "자세히 적어 주세요 (안 적어도 돼요)" },
};
/** 여러 줄 늘림, 초점 아님 (DR-79): 테두리 1 line, 흰 바탕, 그림자 없음. 초점은 눌러서 본다 */
export const MultilineGrowRest: Story = {
  args: { label: "사람 › 가족 › 엄마", value: "- 생신: 3월 2일", multiline: true, grow: true, help: "여기 적힌 대로 꽃용이가 기억해요." },
  render: (args) => (
    <View style={{ height: 320, padding: 20 }}>
      <TextField {...args} />
    </View>
  ),
};
/** 여러 줄 늘림 (NoteEdit): 남은 높이를 채운다. 라벨 위, 도움말 아래 */
export const MultilineGrow: Story = {
  args: {
    label: "사람 › 가족 › 엄마",
    value: "- 생신: 3월 2일\n- 좋아하는 것: 꽃, 특히 프리지어\n- 사는 곳: [[장소/엄마 집]]",
    multiline: true,
    grow: true,
    help: "여기 적힌 대로 꽃용이가 기억해요.",
  },
  render: (args) => (
    <View style={{ height: 420, padding: 20 }}>
      <TextField {...args} />
    </View>
  ),
};
