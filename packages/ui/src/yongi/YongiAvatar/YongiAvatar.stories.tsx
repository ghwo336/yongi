import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { YongiAvatar } from "./YongiAvatar";

const meta = {
  title: "yongi/YongiAvatar",
  component: YongiAvatar,
  args: { species: "flower", size: 64, backdrop: "none" },
} satisfies Meta<typeof YongiAvatar>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 네 종 */
export const FourSpecies: Story = {
  render: (args) => (
    <View style={{ flexDirection: "row", gap: 12 }}>
      <YongiAvatar {...args} species="forest" />
      <YongiAvatar {...args} species="water" />
      <YongiAvatar {...args} species="flower" />
      <YongiAvatar {...args} species="star" />
    </View>
  ),
};

/** 크기 8가지 */
export const EightSizes: Story = {
  render: (args) => (
    <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8 }}>
      {([20, 24, 36, 56, 64, 76, 88, 120] as const).map((size) => (
        <YongiAvatar key={size} {...args} size={size} />
      ))}
    </View>
  ),
};

/** 뒤 원 없음, 테두리 원, 회색 원, 꽃색 연한 원 */
export const Backdrops: Story = {
  render: (args) => (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
      <YongiAvatar {...args} size={56} backdrop="none" />
      <YongiAvatar {...args} size={56} backdrop="ring" />
      <YongiAvatar {...args} size={56} backdrop="surface" />
      <YongiAvatar {...args} size={56} backdrop="tint" />
    </View>
  ),
};

/** 흐림 (쉬는 중) */
export const Dim: Story = { args: { dim: true, size: 76 } };
