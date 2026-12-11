import type { Meta, StoryObj } from "@storybook/react-native";
import { ErrandRow } from "./ErrandRow";

const meta = {
  title: "errand/ErrandRow",
  component: ErrandRow,
  args: {
    icon: "order",
    title: "점심, 김밥 외 1개",
    sub: "주문 서비스, 오후 12:10",
    amount: "9,500원",
    status: { label: "다녀옴", tone: "muted" },
    onPress: () => {},
  },
} satisfies Meta<typeof ErrandRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Done: Story = {};
export const Failed: Story = {
  args: { icon: "flower", title: "꽃다발 주문", sub: "한 번에 쓸 돈 5만 원을 넘었어요", amount: "62,000원", struck: true, status: { label: "못 감", tone: "danger" } },
};
export const Running: Story = {
  args: { icon: "reserve", title: "강남 화로 예약", sub: "보증금 20,000원 들고 가는 중", amount: undefined, status: { label: "하는 중", tone: "accent" } },
};
/** DR-72 환불됨: 금액 아래 오른쪽 good 꼬리표, 금액은 muted 취소선, "취소됨"은 뺀다 (DevAnswers1209d, DR-100) */
export const Refunded: Story = {
  args: { icon: "order", title: "김밥 두 줄", sub: "12월 4일(목) · 김밥천국 합정점", amount: "9,000원", amountTag: "환불됨", status: { label: "취소됨", tone: "muted" } },
};
/** DR-100 돈이 나가지 않고 취소만 됐을 때: 금액 없이 muted "취소됨" 하나 */
export const CancelledNoMoney: Story = {
  args: { icon: "order", title: "김밥 두 줄", sub: "12월 4일(목) · 김밥천국 합정점", amount: undefined, status: { label: "취소됨", tone: "muted" } },
};
/** DR-110 중고 줄: 종류 꼬리표, 매물 사진, 내 확인 필요 (꽃색 알약) */
export const MarketNeedsYou: Story = {
  args: { icon: "tag", kindLabel: "중고 팔기", thumbUrl: "https://example.invalid/mouse.jpg", title: "마우스 MX Master 3S", sub: "물용이와 82,000원에 맞췄어요", amount: "82,000원", status: { label: "내 확인 필요", tone: "accent", shape: "pill" } },
};
/** DR-110 흥정 중: 점 꼬리표 */
export const MarketHaggling: Story = {
  args: { icon: "tag", kindLabel: "중고 팔기", thumbUrl: "https://example.invalid/airpods.jpg", title: "에어팟 프로 2세대", sub: "별용이와 흥정 중 · 상대 80,000원", amount: "95,000원", status: { label: "흥정 중", tone: "muted", shape: "dot" } },
};
/** DR-110 사진 없는 구하기: search 아이콘 상자, 가격 자리 "30만 원까지" */
export const MarketWantSearching: Story = {
  args: { icon: "search", kindLabel: "중고 구하기", title: "닌텐도 스위치 OLED", sub: "파는 사람 찾는 중 · 5일째", amount: "30만 원까지", status: { label: "찾는 중", tone: "muted", shape: "dot" } },
};
/** DR-110 거래 중 (글자만) */
export const MarketTrading: Story = {
  args: { icon: "search", kindLabel: "중고 구하기", thumbUrl: "https://example.invalid/ipad.jpg", title: "아이패드 에어 5세대", sub: "돈 맡김 · 12월 12일(금) 홍대입구역", amount: "420,000원", status: { label: "거래 중", tone: "muted" } },
};
/** DR-112 내린 줄: 그만둠, 꼬리표 muted 내렸어요 (취소선 없음) */
export const MarketWithdrawn: Story = {
  args: { icon: "tag", kindLabel: "중고 팔기", title: "캠핑 의자 2개", sub: "그만둠", amount: "40,000원", status: { label: "내렸어요", tone: "muted" } },
};
/** DR-110 다른 줄에도 종류 꼬리표 */
export const WithKind: Story = { args: { kindLabel: "주문" } };
/** 긴 제목은 한 줄 말줄임 */
export const LongTitle: Story = {
  args: { kindLabel: "중고 구하기", icon: "search", title: "닌텐도 스위치 OLED 화이트 박스 풀구성 정품 케이스 포함", sub: "파는 사람 찾는 중 · 12일째, 합정, 망원, 상수 근처", amount: "30만 원까지", status: { label: "찾는 중", tone: "muted", shape: "dot" } },
};
