import type { Meta, StoryObj } from "@storybook/react-native";
import { IconPointList } from "./IconPointList";

const meta = {
  title: "base/IconPointList",
  component: IconPointList,
  args: {
    items: [
      { icon: "idCard", text: "카카오로 인증해요" },
      { icon: "link", text: "인증했다는 결과만 마루 체인에 남아요" },
      { icon: "shield", text: "인증 안 하면 심부름에 돈을 쓸 수 없어요" },
    ],
  },
} satisfies Meta<typeof IconPointList>;

export default meta;
type Story = StoryObj<typeof meta>;

export const IconMarker: Story = { args: { marker: "icon" } };
export const DotMarker: Story = {
  args: {
    marker: "dot",
    items: [{ text: "꽃용이 신분증 만들기" }, { text: "한 번에 쓸 돈 정하기 (50,000원)" }, { text: "심부름 길 열기" }],
  },
};
/** 회색 판 안 (panel) */
export const InPanel: Story = {
  args: {
    marker: "dot",
    panel: true,
    items: [{ text: "가게가 받았을 때" }, { text: "한도를 넘어서 물어볼 때" }, { text: "못 가고 돌아왔을 때" }],
  },
};
/** 줄 사이 선 (divided) */
export const Divided: Story = { args: { marker: "icon", panel: true, divided: true } };
/** 단계 표시: done 체크 꽃색, now PulseDots 4x3 꽃색, todo 회색 점 (Waking 보드) */
export const Steps: Story = {
  args: {
    items: [
      { text: "꽃용이 신분증 만들기", state: "done" },
      { text: "한 번에 쓸 돈 정하기 (50,000원)", state: "now" },
      { text: "심부름 길 열기", state: "todo" },
    ],
  },
};
