import { View } from "react-native";
import type { Meta, StoryObj } from "@storybook/react-native";
import { SiteRow } from "./SiteRow";

const meta = {
  title: "web/SiteRow",
  component: SiteRow,
  args: { state: "seen", label: "letskorail.com 봤어요" },
  decorators: [
    (Story) => (
      <View style={{ padding: 20 }}>
        <Story />
      </View>
    ),
  ],
} satisfies Meta<typeof SiteRow>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 본 것 */
export const Seen: Story = {};
/** 보는 중 (점 깜빡임) */
export const Reading: Story = { args: { state: "reading", label: "srail.kr 보는 중" } };
/** 보는 중, 동작 줄이기: 점 0.6 고정 */
export const ReadingReducedMotion: Story = { args: { state: "reading", label: "srail.kr 보는 중", animate: false } };
/** 긴 주소: 한 줄, 말줄임 */
export const LongAddress: Story = { args: { label: "reservation.very-long-train-service-address.example.co.kr/path/to/page 봤어요" } };
