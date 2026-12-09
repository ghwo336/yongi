import type { Meta, StoryObj } from "@storybook/react-native";
import { PeerTalkBar } from "./PeerTalkBar";

const meta = {
  title: "peer/PeerTalkBar",
  component: PeerTalkBar,
  args: { label: "꽃용이에게 말하기", onTalk: () => undefined },
} satisfies Meta<typeof PeerTalkBar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
/** 내 확인 필요: 위에 꽃색 연한 판과 "확인하러 가기" (대화의 확인 카드로 간다, 돈 버튼 아님) */
export const NeedsYou: Story = {
  args: {
    needs: { title: "가격이 맞았어요.", body: "대화에서 확인하면 거래가 시작돼요.", action: "확인하러 가기", onPress: () => undefined },
  },
};
/** 끊김: 말하기는 된다 (이동이라). 모양은 기본과 같다 */
export const Offline: Story = {};
