import type { Meta, StoryObj } from "@storybook/react-native";
import { Text } from "react-native";
import { YongiAvatar } from "../../yongi/YongiAvatar";
import { Panel } from "../../base/Panel";
import { SiteRow } from "../../web/SiteRow";
import { PeerMessage } from "../../market/PeerMessage";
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

/** 웹 찾기 사이트 줄 (WebSearching 보드): SiteRow 본 것과 보는 중 */
const sites = (
  <Panel tone="white">
    <SiteRow state="seen" label="letskorail.com 봤어요" />
    <SiteRow state="reading" label="srail.kr 보는 중" />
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

/** 작게 (내역) + 제목 앞 종류 꼬리표 (DR-110, ErrandsMarket 보드): 흰 바탕 */
export const CompactKind: Story = {
  args: { state: "paying", compact: true, icon: "reserve", kindTag: "예약", title: "강남 화로 예약", sub: "보증금 들고 가는 중", startedAtMs: NOW - 12000, children: undefined, onPress: () => {} },
};

/** 웹 찾는 중: 사이트 줄 + 멈추기 (WebSearching 보드) */
export const Searching: Story = {
  args: {
    state: "searching",
    icon: "globe",
    title: "웹에서 찾는 중",
    sub: "토요일 부산 가는 SRT 남은 자리",
    startedAtMs: NOW - 18000,
    children: sites,
    action: { icon: "stop", label: "멈추기", onPress: () => undefined },
  },
};
/** 웹 멈춤: 시간 없음, 멈추기 없음 (WebCardStates 보드) */
export const Stopped: Story = {
  args: { state: "stopped", icon: "globe", title: "웹에서 찾기 멈춤", sub: "1분이 넘게 걸렸어요", startedAtMs: undefined, children: sites },
};

/** 용이끼리 짧은 카드 (MainPeerCard, DR-88): 마지막 말 하나와 "이야기 보기" */
export const PeerShort: Story = {
  args: {
    state: "waiting",
    icon: "tag",
    title: "별용이와 이야기 중",
    sub: "에어팟 프로 2세대",
    statusLabel: "진행 중",
    children: (
      <Panel tone="white">
        <PeerMessage from="theirs" name="별용이" text="목요일 저녁 7시, 합정역 괜찮을까요?" mineSpecies="flower" theirsSpecies="star" />
      </Panel>
    ),
    footerAction: { label: "이야기 보기", onPress: () => undefined },
  },
};

/** 용이끼리 카드 끝남 접힌 모양 (DR-95, DevAnswers1209d): 합의 (체크 good) */
export const PeerEndedAgreed: Story = {
  args: { state: "done", icon: "tag", title: "별용이와 이야기 끝", sub: "에어팟 프로 2세대", doneLabel: "끝남", children: undefined, ended: { text: "가격이 맞아 거래 카드로 넘어갔어요", good: true }, footerAction: { label: "이야기 보기", onPress: () => undefined } },
};
/** 안 맞음 (체크 없음) */
export const PeerEndedMismatch: Story = {
  args: { state: "done", icon: "tag", title: "별용이와 이야기 끝", sub: "에어팟 프로 2세대", doneLabel: "끝남", children: undefined, ended: { text: "가격이 안 맞아 이야기를 마쳤어요" }, footerAction: { label: "이야기 보기", onPress: () => undefined } },
};
