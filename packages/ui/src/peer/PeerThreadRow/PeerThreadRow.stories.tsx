import type { Meta, StoryObj } from "@storybook/react-native";
import { PeerThreadRow } from "./PeerThreadRow";

const meta = {
  title: "peer/PeerThreadRow",
  component: PeerThreadRow,
  args: {
    theirs: { name: "별용이", species: "star" },
    mine: { species: "flower" },
    kindLabel: "중고 · 파는 중",
    title: "에어팟 프로 2세대 · 합정역",
    lastMessage: "별용이: 목요일 저녁 7시, 합정역 괜찮을까요?",
    timeLabel: "방금",
    status: "talking",
    statusLabel: "이야기 중",
    onPress: () => undefined,
  },
} satisfies Meta<typeof PeerThreadRow>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 이야기 중: 회색 점과 글 (DR-91, 꽃색은 사람이 할 일에만) */
export const Talking: Story = {};
/** 내 확인 필요: 꽃색 글, 연한 바탕 */
export const NeedsYou: Story = {
  args: {
    theirs: { name: "물용이", species: "water" },
    kindLabel: "중고 · 사는 중",
    title: "아이패드 에어 5세대 · 홍대입구역",
    lastMessage: "물용이: 그럼 42만 원에 할게요.",
    timeLabel: "3분 전",
    status: "needs_you",
    statusLabel: "내 확인 필요",
  },
};
export const DoneDeal: Story = {
  args: {
    kindLabel: "중고 · 팔았음",
    title: "닌텐도 스위치 · 연남동",
    lastMessage: "꽃용이: 감사합니다. 잘 쓰세요.",
    timeLabel: "12월 5일",
    status: "done_deal",
    statusLabel: "거래했어요",
  },
};
export const DoneOff: Story = {
  args: {
    theirs: { name: "숲용이", species: "forest" },
    kindLabel: "중고 · 안 맞음",
    title: "에어팟 프로 2세대 · 망원역",
    lastMessage: "숲용이: 이번엔 어렵겠어요.",
    timeLabel: "12월 3일",
    status: "done_off",
    statusLabel: "이야기가 끝났어요",
  },
};
/** 긴 마지막 말은 한 줄에서 말줄임 */
export const LongLastMessage: Story = {
  args: { lastMessage: "별용이: 목요일 저녁 7시에 합정역 2번 출구 앞 편의점 옆에서 만나면 어떨까요? 상자와 케이블도 같이 가져올게요." },
};
/** 누르는 동안: 줄 전체에 ink 6% 덮개 */
export const Pressed: Story = { args: { pressed: true } };
