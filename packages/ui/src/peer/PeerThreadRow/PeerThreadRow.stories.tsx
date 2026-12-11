import type { Meta, StoryObj } from "@storybook/react-native";
import { PeerThreadRow, PeerWaitingRow } from "./PeerThreadRow";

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
/** 끝남 탭: 내가 팔았다 (good 체크, DR-93) */
export const Sold: Story = {
  args: {
    kindLabel: "중고 · 팔았음",
    title: "닌텐도 스위치 · 연남동",
    lastMessage: "꽃용이: 감사합니다. 잘 쓰세요.",
    timeLabel: "12월 5일",
    status: "sold",
    statusLabel: "팔았어요",
  },
};
/** 끝남 탭: 내가 샀다 */
export const Bought: Story = {
  args: {
    theirs: { name: "물용이", species: "water" },
    kindLabel: "중고 · 샀음",
    title: "아이패드 에어 5세대 · 홍대입구역",
    lastMessage: "물용이: 잘 받았다니 다행이에요.",
    timeLabel: "12월 4일",
    status: "bought",
    statusLabel: "샀어요",
  },
};
/** 진행 중 탭: 돈 맡김, 건넴, 받음 (회색 600, 꽃색 아님) */
export const Trading: Story = {
  args: { kindLabel: "중고 · 파는 중", lastMessage: "별용이: 내일 건넬게요.", status: "trading", statusLabel: "거래 중" },
};
/** 진행 중 탭: 문제 신고 */
export const Checking: Story = {
  args: { kindLabel: "중고 · 사는 중", lastMessage: "별용이: 확인하고 있어요.", status: "checking", statusLabel: "확인 중" },
};
/** 끝남 탭: 값이나 조건이 안 맞음 */
export const Mismatch: Story = {
  args: {
    theirs: { name: "숲용이", species: "forest" },
    kindLabel: "중고 · 안 맞음",
    title: "에어팟 프로 2세대 · 망원역",
    lastMessage: "숲용이: 이번엔 어렵겠어요.",
    timeLabel: "12월 3일",
    status: "mismatch",
    statusLabel: "안 맞았어요",
  },
};
/** 끝남 탭: 기한 지남, 한쪽이 그만 */
export const Closed: Story = {
  args: {
    theirs: { name: "숲용이", species: "forest" },
    kindLabel: "중고 · 안 맞음",
    title: "에어팟 프로 2세대 · 망원역",
    lastMessage: "숲용이: 답이 없어서 접을게요.",
    timeLabel: "12월 2일",
    status: "closed",
    statusLabel: "이야기가 끝났어요",
  },
};
/** 환불로 끝난 거래 (DR-97): "환불됐어요" muted */
export const Refunded: Story = {
  args: {
    kindLabel: "중고 · 안 맞음",
    title: "김밥 두 줄 · 합정",
    lastMessage: "별용이: 환불해 드렸어요.",
    timeLabel: "12월 5일",
    status: "refunded",
    statusLabel: "환불됐어요",
  },
};
/** 긴 마지막 말은 한 줄에서 말줄임 */
export const LongLastMessage: Story = {
  args: { lastMessage: "별용이: 목요일 저녁 7시에 합정역 2번 출구 앞 편의점 옆에서 만나면 어떨까요? 상자와 케이블도 같이 가져올게요." },
};
/** 누르는 동안: 줄 전체에 ink 6% 덮개 */
export const Pressed: Story = { args: { pressed: true } };
/** 흥정 중 (DR-109): 이야기 중과 같은 모양, 회색 점 + "흥정 중" */
export const Haggling: Story = {
  args: { lastMessage: "별용이: 박스가 없어서 조금만 깎아 주세요. · 80,000원", status: "haggling", statusLabel: "흥정 중" },
};
/** 상대 찾는 중 (DR-111, PeerListWaiting 보드): 매물 사진 + 내 얼굴, "N일째" */
export const WaitingSell: Story = {
  render: () => <PeerWaitingRow mine={{ species: "flower" }} photoUrl="https://example.invalid/chair.jpg" title="캠핑 의자 2개" sub="중고 팔기 · 40,000원" timeLabel="2일째" statusLabel="상대 찾는 중" onPress={() => undefined} />,
};
/** 상대 찾는 중, 사진 없는 구하기: search 회색 상자 */
export const WaitingBuy: Story = {
  render: () => <PeerWaitingRow last mine={{ species: "flower" }} title="닌텐도 스위치 OLED" sub="중고 구하기 · 30만 원까지" timeLabel="5일째" statusLabel="상대 찾는 중" onPress={() => undefined} />,
};
