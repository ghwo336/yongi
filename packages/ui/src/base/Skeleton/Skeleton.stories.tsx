import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { color } from "../../tokens";
import { Skeleton } from "./Skeleton";

const meta = {
  title: "base/Skeleton",
  component: Skeleton,
  args: { width: 140, height: 12, animate: true },
  decorators: [(Story) => <View style={{ padding: 18, backgroundColor: color.bg }}>{Story()}</View>],
} satisfies Meta<typeof Skeleton>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 덩어리 하나 */
export const Block: Story = {};

/** SkeletonStates 보드: 심부름 줄 (아이콘 40 모서리 12, 글 140 x 12 / 100 x 10, 오른쪽 60 x 12 / 36 x 10, 줄 위아래 12 (실제 ErrandRow), 사이 12) */
export const ErrandRows: Story = {
  render: () => (
    <View testID="skeleton-errand-rows" style={{ borderTopWidth: 1, borderTopColor: color.line, paddingTop: 6 }}>
      {Array.from({ length: 6 }, (_, index) => (
        <View key={index} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12 }}>
          <Skeleton width={40} height={40} radius={12} />
          <View style={{ flexGrow: 1, gap: 6 }}>
            <Skeleton width={140} height={12} />
            <Skeleton width={100} height={10} />
          </View>
          <View style={{ alignItems: "flex-end", gap: 6 }}>
            <Skeleton width={60} height={12} />
            <Skeleton width={36} height={10} />
          </View>
        </View>
      ))}
    </View>
  ),
};

/** SkeletonStates 보드: 용이끼리 줄 (얼굴 44 원, 글 120 x 12, 150 x 10, 200 x 12, 56 x 10, 사이 7, 줄 위아래 14와 아래 선) */
export const PeerRows: Story = {
  render: () => (
    <View testID="skeleton-peer-rows" style={{ borderTopWidth: 1, borderTopColor: color.line, paddingTop: 6 }}>
      {Array.from({ length: 4 }, (_, index) => (
        <View key={index} style={{ flexDirection: "row", gap: 12, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: color.line }}>
          <Skeleton width={44} height={44} radius={22} />
          <View style={{ flexGrow: 1, gap: 7 }}>
            <Skeleton width={120} height={12} />
            <Skeleton width={150} height={10} />
            <Skeleton width={200} height={12} />
            <Skeleton width={56} height={10} />
          </View>
        </View>
      ))}
    </View>
  ),
};

/** SkeletonStates 보드 (DR-92): 내 중고 거래 줄 (사진 56 모서리 12, 글 140 x 12 / 100 x 10, 상태 44 x 12, 줄 위아래 10, 사이 12, 5줄) */
export const MarketRows: Story = {
  render: () => (
    <View testID="skeleton-market-rows">
      {Array.from({ length: 5 }, (_, index) => (
        <View key={index} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10 }}>
          <Skeleton width={56} height={56} radius={12} />
          <View style={{ flexGrow: 1, gap: 6 }}>
            <Skeleton width={140} height={12} />
            <Skeleton width={100} height={10} />
          </View>
          <Skeleton width={44} height={12} />
        </View>
      ))}
    </View>
  ),
};

/** SkeletonStates 보드 (DR-92): 연결된 서비스 줄 (아이콘 40 모서리 12, 글 120 x 12 / 150 x 10, 버튼 56 x 34 모서리 17, 묶음 3줄과 2줄) */
export const ServiceRows: Story = {
  render: () => (
    <View testID="skeleton-service-rows" style={{ gap: 10 }}>
      {[3, 2].map((count) => (
        <View key={count} style={{ borderWidth: 1, borderColor: color.line, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 4 }}>
          {Array.from({ length: count }, (_, index) => (
            <View key={index} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10 }}>
              <Skeleton width={40} height={40} radius={12} />
              <View style={{ flexGrow: 1, gap: 6 }}>
                <Skeleton width={120} height={12} />
                <Skeleton width={150} height={10} />
              </View>
              <Skeleton width={56} height={34} radius={17} />
            </View>
          ))}
        </View>
      ))}
    </View>
  ),
};

/** SkeletonStates 보드 (DR-92): 상세 첫 불러오기 (공통. 옆 20 (DR-96), 위 아이콘 56 모서리 16, 제목 160 x 16, 부제 110 x 11, 회색 판 모서리 20 안 70 x 11 / 90 x 11 네 줄, 아래 버튼 자리 54) */
export const Detail: Story = {
  render: () => (
    <View testID="skeleton-detail" style={{ paddingHorizontal: 20 }}>
      <View style={{ alignItems: "center", gap: 10, paddingTop: 18, paddingBottom: 14 }}>
        <Skeleton width={56} height={56} radius={16} />
        <Skeleton width={160} height={16} />
        <Skeleton width={110} height={11} />
      </View>
      <View style={{ backgroundColor: color.surface, borderRadius: 20, paddingVertical: 10, paddingHorizontal: 14 }}>
        {Array.from({ length: 4 }, (_, index) => (
          <View key={index} style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 6 }}>
            <Skeleton width={70} height={11} />
            <Skeleton width={90} height={11} />
          </View>
        ))}
      </View>
      <View style={{ marginTop: 14 }}>
        <Skeleton width="100%" height={54} radius={27} />
      </View>
    </View>
  ),
};

/** 정지 (동작 줄이기와 같은 0.6) */
export const Still: Story = { args: { animate: false } };
