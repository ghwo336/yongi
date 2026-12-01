import type { Meta, StoryObj } from "@storybook/react-native";
import { TrainLeg } from "../TrainLeg";
import { OptionRow } from "./OptionRow";

const meta = {
  title: "errand/OptionRow",
  component: OptionRow,
  args: {
    icon: "reserve",
    title: "강남 화로",
    sub: "금요일 7시, 4명 자리 있음",
    strong: "보증금 20,000원",
    accessibilityLabel: "강남 화로, 금요일 7시, 4명 자리 있음, 보증금 20,000원",
    onPress: () => undefined,
  },
} satisfies Meta<typeof OptionRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
/** 누름 (시안에 눌린 모양이 없어 기본과 같다. 디자인 요청 대상) */
export const Pressed: Story = {};
export const Busy: Story = { args: { busy: true } };
export const Disabled: Story = { args: { disabled: true } };
/** 안에 TrainLeg (TrainPick 보드) */
export const WithTrainLeg: Story = {
  args: {
    icon: undefined,
    title: undefined,
    sub: undefined,
    strong: undefined,
    children: <TrainLeg dep={{ time: "08:00", station: "서울" }} arr={{ time: "10:40", station: "부산" }} trainType="KTX" />,
  },
};
