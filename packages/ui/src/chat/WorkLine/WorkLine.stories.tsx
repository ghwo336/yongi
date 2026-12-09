import type { Meta, StoryObj } from "@storybook/react-native";
import { WorkLine } from "./WorkLine";

const meta = {
  title: "chat/WorkLine",
  component: WorkLine,
  args: { icon: "globe", label: "웹에서 찾는 중" },
} satisfies Meta<typeof WorkLine>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 한 줄 */
export const OneLine: Story = {};
/** 둘째 줄 (오래 걸림, 8초) */
export const Slow: Story = { args: { slowLabel: "시간이 조금 걸리고 있어요. 그만하려면 멈추기를 눌러 주세요." } };
/** 끝에 점 (답 중간에 일할 때) */
export const WithDots: Story = { args: { icon: "search", label: "자리 확인하는 중", dots: true } };
/** 동작 줄이기: 기기 설정에서 켜면 페이드와 점이 멈춘다 (점은 정지 0.6) */
export const ReducedMotion: Story = { args: { icon: "spark", label: "생각하는 중", dots: true } };
