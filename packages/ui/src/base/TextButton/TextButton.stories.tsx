import type { Meta, StoryObj } from "@storybook/react-native";
import { TextButton } from "./TextButton";

const meta = {
  title: "base/TextButton",
  component: TextButton,
  args: { label: "나중에", onPress: () => undefined, tone: "muted" },
} satisfies Meta<typeof TextButton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Muted: Story = { args: { tone: "muted" } };
export const Ink: Story = { args: { tone: "ink" } };
export const Danger: Story = { args: { tone: "danger", label: "이 권한 끄기" } };
export const WithIcon: Story = { args: { icon: "shield", tone: "ink", label: "마루 체인 영수증" } };
export const TopBorder: Story = { args: { topBorder: true, icon: "shield", tone: "ink", label: "마루 체인 영수증" } };
export const Busy: Story = { args: { busy: true } };
export const Disabled: Story = { args: { disabled: true } };
/** 꽃색 (중고 끝 카드 "마루 체인 영수증") */
export const Accent: Story = { args: { tone: "accent", label: "마루 체인 영수증" } };
/** 상세 맨 아래 내리기 (DR-112): 15/600 danger */
export const StrongDanger: Story = { args: { tone: "danger", strong: true, label: "매물 내리기" } };
