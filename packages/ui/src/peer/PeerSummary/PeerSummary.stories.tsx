import type { Meta, StoryObj } from "@storybook/react-native";
import { PeerSummary } from "./PeerSummary";

const meta = {
  title: "peer/PeerSummary",
  component: PeerSummary,
  args: {
    title: "에어팟 프로 2세대",
    tag: "중고 · 내가 파는 중",
    lines: [
      { label: "공개 가격", value: "180,000원" },
      { label: "만날 곳", value: "합정역" },
      { label: "상태", value: "이야기 중" },
    ],
    privateNote: "내 최저가는 상대 용이에게 보이지 않아요",
  },
} satisfies Meta<typeof PeerSummary>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 사진 있음 (중고). 주소는 하네스에서 못 받으면 회색 자리 */
export const WithPhoto: Story = { args: { photoUrl: "https://picsum.photos/seed/airpods/112" } };
export const WithoutPhoto: Story = {
  args: {
    title: "아이패드 에어 5세대",
    tag: "중고 · 내가 사는 중",
    lines: [
      { label: "맞춘 가격", value: "420,000원" },
      { label: "만날 곳", value: "홍대입구역" },
      { label: "상태", value: "내 확인 필요" },
    ],
    privateNote: "내 최고가는 상대 용이에게 보이지 않아요",
  },
};
export const OneLine: Story = { args: { lines: [{ label: "만날 곳", value: "합정역" }] } };
export const NoLockNote: Story = { args: { privateNote: undefined } };
/** 다른 템플릿 예시 (2차 약속 잡기): 화면은 그대로, 꼬리표와 줄만 다르다 */
export const OtherTemplate: Story = {
  args: {
    title: "토요일 점심 약속",
    tag: "약속 잡기",
    lines: [
      { label: "후보", value: "토 12:30, 토 13:00" },
      { label: "장소", value: "성수" },
    ],
    privateNote: "내 일정은 비는 시간만 알려요",
  },
};
