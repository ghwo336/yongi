import type { Meta, StoryObj } from "@storybook/react-native";
import { TrainLeg } from "./TrainLeg";

const meta = {
  title: "errand/TrainLeg",
  component: TrainLeg,
  args: { dep: { time: "08:00", station: "서울" }, arr: { time: "10:40", station: "부산" }, trainType: "KTX", depLabel: "출발", arrLabel: "도착", size: "md" },
} satisfies Meta<typeof TrainLeg>;

export default meta;
type Story = StoryObj<typeof meta>;

/** md (시각 20) */
export const Md: Story = { args: { size: "md" } };
/** lg (시각 22, 표 상세) */
export const Lg: Story = { args: { size: "lg" } };
