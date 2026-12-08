import { View } from "react-native";
import type { Meta, StoryObj } from "@storybook/react-native";
import { color } from "../../tokens";
import { SourceRow } from "./SourceRow";

const meta = {
  title: "web/SourceRow",
  component: SourceRow,
  args: { title: "SRT 승차권 예매", host: "srail.kr", seen: "오후 5:20에 봄", openLabel: "앱 밖에서 열기", onPress: () => undefined },
  decorators: [
    (Story) => (
      <View style={{ padding: 20 }}>
        <View style={{ backgroundColor: color.surface, borderRadius: 20, paddingHorizontal: 16 }}>
          <Story />
        </View>
      </View>
    ),
  ],
} satisfies Meta<typeof SourceRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Last: Story = { args: { last: true, title: "열차 조회", host: "letskorail.com", seen: "오후 5:19에 봄" } };
/** 긴 제목 (말줄임은 아래 글만 시안에 있다. 제목은 줄바꿈) */
export const LongTitle: Story = {
  args: { title: "SRT 승차권 예매와 열차 조회 그리고 좌석 선택과 결제 안내 페이지 전체 보기", host: "srail.kr/very/long/address/for/the/source", last: true },
};
/** 누르는 동안 (0.6): 시안에 눌린 모양이 없어 투명도만. 하네스에서 눌러 본다 */
export const Pressed: Story = {};
