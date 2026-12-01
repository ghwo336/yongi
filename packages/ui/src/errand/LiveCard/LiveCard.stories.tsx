import type { Meta, StoryObj } from "@storybook/react-native";
import { Text } from "react-native";
import { YongiAvatar } from "../../yongi/YongiAvatar";
import { Panel } from "../../base/Panel";
import { CheckRow } from "../CheckRow";
import { LiveCard } from "./LiveCard";
import { styles } from "./LiveCard.styles";

const NOW = Date.now();

const checks = (
  <Panel tone="white">
    <CheckRow state="pass" text="가게가 받음" a11yPrefix="확인됨" />
    <CheckRow state="wait" text="만드는 중" a11yPrefix="기다리는 중" />
    <CheckRow state="todo" text="배달 출발" a11yPrefix="아직" />
  </Panel>
);

const meta = {
  title: "errand/LiveCard",
  component: LiveCard,
  args: { state: "waiting", icon: "order", title: "점심 들고 오는 중", sub: "주문 서비스, 9,500원", startedAtMs: NOW - 252000, children: checks },
} satisfies Meta<typeof LiveCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Paying: Story = { args: { state: "paying", icon: "reserve", title: "보증금 들고 가는 중", sub: "강남 화로, 20,000원", startedAtMs: NOW - 12000 } };
export const Calling: Story = { args: { state: "calling", icon: "phone", title: "강남 화로와 통화 중", sub: "02-000-0000", startedAtMs: NOW - 68000 } };
export const Waiting: Story = {};
/** 멈춤: 시간 없음 */
export const Paused: Story = { args: { state: "paused", startedAtMs: undefined } };
/** 끝: 시간 대신 걸린 시간, 점 없음 */
export const Done: Story = { args: { state: "done", title: "점심 도착", doneLabel: "6분", children: undefined } };
/** 넘기는 중: 시간 자리에 점 8 x 3 (RefundHandoff 보드) */
export const Handoff: Story = { args: { state: "handoff", icon: "phone", title: "강남 화로", sub: "넘기는 중", children: undefined } };
/** 진행 중 글 (중고 이야기, 건네기 카드) */
export const StatusLabel: Story = { args: { state: "waiting", statusLabel: "진행 중", children: undefined } };
/** 작게 (내역) */
export const Compact: Story = {
  args: {
    state: "paying",
    compact: true,
    icon: "reserve",
    title: "강남 화로 예약",
    sub: "보증금 20,000원 들고 가는 중",
    startedAtMs: NOW - 12000,
    children: undefined,
    inlineNote: (
      <>
        <YongiAvatar species="flower" size={20} />
        <Text style={styles.inlineNoteText}>가게가 자리 확인하는 중이에용</Text>
      </>
    ),
    onPress: () => {},
  },
};
