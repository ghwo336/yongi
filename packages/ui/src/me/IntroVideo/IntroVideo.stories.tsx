import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { color } from "../../tokens";
import { IntroVideo } from "./IntroVideo";

const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;

/** 영상 자리 (하네스에는 재생기가 없다: 보드의 첫 장면 바탕색 자리만) */
const frame = <View style={{ flex: 1, backgroundColor: color.black }} />;

const meta = {
  title: "me/IntroVideo",
  component: IntroVideo,
  args: {
    status: "playing",
    video: frame,
    positionSec: 12,
    durationSec: 52,
    timeLabel: (p: number, d: number) => `${clock(p)} / ${clock(d)}`,
    muted: false,
    labels: {
      close: "닫기",
      mute: "소리 끄기",
      unmute: "소리 켜기",
      play: "재생",
      pause: "멈춤",
      seek: "재생 위치",
      failedTitle: "영상을 불러오지 못했어요",
      failedSub: "인터넷 연결을 확인하고 다시 시도해 주세요",
      retry: "다시 시도",
      ask: "꽃용이에게 시켜 보기",
      replay: "다시 보기",
    },
    onClose: () => undefined,
    onToggleMute: () => undefined,
    onPlay: () => undefined,
    onPause: () => undefined,
    onSeek: () => undefined,
    onRetry: () => undefined,
    onAsk: () => undefined,
    onReplay: () => undefined,
  },
} satisfies Meta<typeof IntroVideo>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 재생 중 (위 닫기와 소리, 아래 막대와 0:12 / 0:52. 3초 뒤 사라지고 누르면 다시 보인다) */
export const Playing: Story = {};
/** 멈춤 (가운데 재생 원 72) */
export const Paused: Story = { args: { status: "paused" } };
/** 끝 (검정 0.55 막과 두 버튼) */
export const Ended: Story = { args: { status: "ended", positionSec: 52 } };
/** 불러오는 중 (300ms 뒤 흰 점) */
export const Loading: Story = { args: { status: "loading", positionSec: 0 } };
/** 실패 (이유와 다시 시도, 닫기는 늘 있다) */
export const Failed: Story = { args: { status: "failed", positionSec: 0 } };
