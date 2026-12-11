import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { color } from "../../tokens";
import { BlockButton } from "./BlockButton";

const meta = {
  title: "base/BlockButton",
  component: BlockButton,
  args: { label: "파우치로 시작하기", onPress: () => undefined, kind: "primary", size: "md" },
} satisfies Meta<typeof BlockButton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Primary: Story = { args: { kind: "primary" } };
export const Danger: Story = { args: { kind: "danger", label: "계정 지우기" } };
export const Md52: Story = { args: { size: "md" } };
export const Sheet54: Story = { args: { size: "sheet", label: "파우치로 승인" } };
export const Disabled: Story = { args: { disabled: true } };
export const Busy: Story = { args: { busy: true } };
/** 어두운 바탕 위 흰 버튼 (용이 소개 영상 끝, DR-113) */
export const Inverse: Story = { args: { kind: "inverse", label: "꽃용이에게 시켜 보기" }, render: (args) => <View style={{ padding: 16, backgroundColor: color.black }}><BlockButton {...args} /></View> };
/** 어두운 바탕 위 흰 테두리 버튼 (용이 소개 영상 끝, DR-113) */
export const InverseOutline: Story = { args: { kind: "inverseOutline", label: "다시 보기" }, render: (args) => <View style={{ padding: 16, backgroundColor: color.black }}><BlockButton {...args} /></View> };
