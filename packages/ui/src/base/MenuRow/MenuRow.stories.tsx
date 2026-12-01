import type { Meta, StoryObj } from "@storybook/react-native";
import { MenuRow } from "./MenuRow";

const meta = {
  title: "base/MenuRow",
  component: MenuRow,
  args: { icon: "wallet", label: "지갑", value: "54,000원", onPress: () => undefined },
} satisfies Meta<typeof MenuRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithValue: Story = {};
export const WithoutValue: Story = { args: { icon: "bell", label: "알림", value: undefined } };
/** 값 꽃색 (MeNew "아직 안 했어요") */
export const AccentValue: Story = { args: { icon: "idCard", label: "본인 인증", value: "아직 안 했어요", valueTone: "accent" } };
/** 빨강, 꺾쇠 없음 (계정 지우기) */
export const DangerNoChevron: Story = { args: { icon: "trash", label: "계정 지우기", value: undefined, tone: "danger", chevron: false } };
/** 누를 수 없음 (꺾쇠 없음: 인증된 본인 인증 줄) */
export const NotPressable: Story = { args: { icon: "idCard", label: "본인 인증", value: "카카오로 됨", chevron: false, disabled: true } };
