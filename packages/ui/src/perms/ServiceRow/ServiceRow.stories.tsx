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
/** 등급 줄 (ServicesCatalog 보드): 설명 아래 12 / 600 회색 */
export const WithAccess: Story = { args: { access: "읽기와 쓰기" } };
export const ReadOnlyAccess: Story = { args: { icon: "map", name: "카카오맵", desc: "장소 찾기, 걸리는 시간", access: "읽기만", connected: false } };
/** 만료: 셋째 줄 자리 빨강 + "다시 연결" 버튼 */
export const Expired: Story = {
  args: { icon: "mail", name: "Gmail", desc: "예약, 결제 확인 메일 찾기", state: "expired", expiredLabel: "연결이 만료됐어요", reconnectLabel: "다시 연결" },
};
