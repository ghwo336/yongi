import type { Meta, StoryObj } from "@storybook/react-native";
import { Banner } from "./Banner";

const meta = {
  title: "base/Banner",
  component: Banner,
  args: { icon: "offline", text: "인터넷이 끊겼어요. 다시 연결되면 이어서 할게용." },
} satisfies Meta<typeof Banner>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
/** DR-67 LoginOffline 띠: 끝에서 끝, 높이 40 + 위 안전 영역, 가운데 (DevAnswers1209d "오프라인 띠") */
export const Band: Story = { args: { variant: "band", icon: "offline", text: "인터넷에 연결되어 있지 않아요" } };
