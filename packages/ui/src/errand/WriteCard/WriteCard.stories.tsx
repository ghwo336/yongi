import type { Meta, StoryObj } from "@storybook/react-native";
import { WriteCard } from "./WriteCard";

const noop = () => {};

const MAIL_BODY = "안녕하세요, 송년회 장소 알려드려요.\n12월 12일 금요일 저녁 7시, 강남 화로(강남역 3번 출구 2분)예요.\n보증금은 제가 냈어요.";

const meta = {
  title: "errand/WriteCard",
  component: WriteCard,
  args: {
    service: { icon: "mail", label: "Gmail로 보내기" },
    say: "이 메일 보낼까용?",
    fields: [
      { label: "받는 사람", value: "김팀장 외 3명" },
      { label: "제목", value: "송년회 장소 안내" },
    ],
    body: MAIL_BODY,
    foot: "내 Gmail 계정으로 보내져요",
    primary: { label: "보내기", onPress: noop },
    secondary: { label: "고칠래", onPress: noop },
  },
} satisfies Meta<typeof WriteCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 묻는 중 (WriteConfirm 보드) */
export const Asking: Story = {};
/** 보내는 중: 보내기 버튼이 진행 중 */
export const Sending: Story = { args: { primary: { label: "보내는 중", onPress: noop, busy: true }, secondary: { label: "고칠래", onPress: noop, disabled: true } } };
/** 보냄: 버튼 자리에 체크와 시각 (ConnectCardStates "쓰기: 보냄") */
export const Sent: Story = { args: { life: "used", usedLabel: "보냈어요 · 오후 5:21" } };
/** 실패: 빨강 한 줄 + 다시 보내기 (ConnectCardStates "쓰기: 실패") */
export const Failed: Story = {
  args: {
    error: "못 보냈어요. Gmail이 받지 않았어요.",
    primary: { label: "다시 보내기", onPress: noop },
    secondary: { label: "그만", onPress: noop },
  },
};
/** 지남: 투명도 0.5, 버튼 없음 (지난 글은 시안에 없어 그리지 않는다. 디자인 요청 후보) */
export const Expired: Story = { args: { life: "expired" } };
/** 비활성(끊김): 두 버튼이 눌리지 않는다 */
export const Offline: Story = { args: { primary: { label: "보내기", onPress: noop, disabled: true }, secondary: { label: "고칠래", onPress: noop, disabled: true } } };
/** 본문 없음 (일정 만들기, 같은 부품) */
export const NoBody: Story = {
  args: {
    service: { icon: "calendar", label: "구글 캘린더에 만들기" },
    say: "이 일정 만들까용?",
    fields: [
      { label: "언제", value: "12월 12일 금 오후 7:00" },
      { label: "어디서", value: "강남 화로" },
      { label: "누구와", value: "팀 4명" },
    ],
    body: undefined,
    foot: "내 구글 캘린더에 들어가요",
    primary: { label: "만들기", onPress: noop },
    secondary: { label: "고칠래", onPress: noop },
  },
};
