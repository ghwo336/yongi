import type { Meta, StoryObj } from "@storybook/react-native";
import { ServiceRow } from "./ServiceRow";

const meta = {
  title: "perms/ServiceRow",
  component: ServiceRow,
  args: {
    icon: "calendar",
    name: "구글 캘린더",
    desc: "일정 보고 미리 챙기기",
    connected: true,
    connectedLabel: "연결됨",
    connectLabel: "연결",
    onConnect: () => undefined,
    onPress: () => undefined,
  },
} satisfies Meta<typeof ServiceRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Connected: Story = {};
export const NotConnected: Story = { args: { icon: "mail", name: "Gmail", desc: "예약 확인 메일 정리", connected: false } };
/** 연결 중 (시안에 모양이 없어 눌리지 않는 것만 다르다. 디자인 요청 대상) */
export const Connecting: Story = { args: { icon: "mail", name: "Gmail", desc: "예약 확인 메일 정리", connected: false, busy: true } };
