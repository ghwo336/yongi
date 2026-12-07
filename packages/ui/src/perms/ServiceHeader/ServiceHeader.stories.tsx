import type { Meta, StoryObj } from "@storybook/react-native";
import { ServiceHeader } from "./ServiceHeader";

const meta = {
  title: "perms/ServiceHeader",
  component: ServiceHeader,
  args: { icon: "calendar", name: "구글 캘린더", account: "hojae@gmail.com", state: "on", statusLabel: "연결됨" },
} satisfies Meta<typeof ServiceHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Connected: Story = {};
/** 만료: 빨강 글 (체크 없음. 시안에 만료 머리 모양이 없어 디자인 요청 후보) */
export const Expired: Story = { args: { icon: "mail", name: "Gmail", state: "expired", statusLabel: "만료" } };
export const NoAccount: Story = { args: { account: undefined } };
