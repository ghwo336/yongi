import type { Meta, StoryObj } from "@storybook/react-native";
import { FaceRating } from "./FaceRating";

const meta = {
  title: "yongi/FaceRating",
  component: FaceRating,
  args: {
    species: "flower",
    items: [
      { face: 3, label: "좋아" },
      { face: 2, label: "그저 그래" },
      { face: 1, label: "별로" },
    ],
    onPick: () => {},
  },
} satisfies Meta<typeof FaceRating>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Idle: Story = {};
export const OneBusy: Story = { args: { busyFace: 2 } };
export const Disabled: Story = { args: { disabled: true } };
/** 다른 종은 같은 입 모양을 종 그림에 얹는다 */
export const OtherSpecies: Story = { args: { species: "star" } };
