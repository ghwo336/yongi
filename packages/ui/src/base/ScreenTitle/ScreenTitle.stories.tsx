import type { Meta, StoryObj } from "@storybook/react-native";
import { ScreenTitle } from "./ScreenTitle";

const meta = {
  title: "base/ScreenTitle",
  component: ScreenTitle,
  args: { title: "본인 인증을 해 주세요", description: "용이가 내 돈으로 심부름하려면 진짜 사람이라는 확인이 필요해요." },
} satisfies Meta<typeof ScreenTitle>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Title1: Story = {};
export const Title2: Story = { args: { size: "title2" } };
export const Title3Center: Story = { args: { size: "title3", center: true, title: "휴대폰에서 승인해 주세요", description: "카카오 인증 알림을 보냈어요.\n휴대폰에서 확인하면 자동으로 넘어가요." } };
export const WithoutDescription: Story = { args: { description: undefined } };
