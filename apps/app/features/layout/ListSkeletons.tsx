import { Skeleton, color, radius } from "@yongi/ui";
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { common } from "../../copy/common";

/**
 * 첫 불러오기 뼈대 (SkeletonStates 보드, DR-91): 모양을 아는 목록이 300ms 넘게 비어 있을 때 가운데 점 대신 최종 모양 그대로.
 * 뼈대는 접근성에서 숨기고 목록 자리가 "불러오는 중"을 한 번 읽는다 (`accessibilityState.busy`).
 * 줄 수와 크기는 보드 값이다 (DR-92 답으로 내 중고 거래와 연결된 서비스도 보드 값이 정본). 뼈대 값은 언제나 실제 부품 값을 따른다.
 */
function Frame({ testID, children }: { testID: string; children: ReactNode }) {
  return (
    <View testID={testID} accessible accessibilityLabel={common.sheetLoading} accessibilityState={{ busy: true }} importantForAccessibility="yes">
      {children}
    </View>
  );
}

/** 심부름: ErrandRow 뼈대 줄 6개. 아이콘 40 모서리 12, 글 줄 140 x 12 / 100 x 10, 금액 자리 60 x 12 / 36 x 10 */
export function ErrandListSkeleton() {
  return (
    <Frame testID="errand-list-skeleton">
      <View style={styles.errandList}>
        {Array.from({ length: 6 }, (_, index) => (
          <View key={index} testID="errand-skeleton-row" style={styles.errandRow}>
            <Skeleton width={40} height={40} radius={12} />
            <View style={styles.grow}>
              <Skeleton width={140} height={12} />
              <Skeleton width={100} height={10} />
            </View>
            <View style={styles.right}>
              <Skeleton width={60} height={12} />
              <Skeleton width={36} height={10} />
            </View>
          </View>
        ))}
      </View>
    </Frame>
  );
}

/** 용이끼리 (PeerThreadRow 뼈대): 줄 4개, 얼굴 44 원, 글 120 x 12, 150 x 10, 200 x 12, 56 x 10. */
export function PeerListSkeleton() {
  return (
    <Frame testID="peer-list-skeleton">
      <View style={styles.errandList}>
        {Array.from({ length: 4 }, (_, index) => (
          <View key={index} style={styles.peerRow}>
            <Skeleton width={44} height={44} radius={22} />
            <View style={[styles.grow, styles.peerTexts]}>
              <Skeleton width={120} height={12} />
              <Skeleton width={150} height={10} />
              <Skeleton width={200} height={12} />
              <Skeleton width={56} height={10} />
            </View>
          </View>
        ))}
      </View>
    </Frame>
  );
}

/** 내 중고 거래: MarketRow 뼈대. 사진 56 모서리 12, 글 줄 140 x 12 / 100 x 10, 상태 자리 44 x 12. 줄 위아래 10, 사이 12 */
export function MarketListSkeleton() {
  return (
    <Frame testID="market-list-skeleton">
      <View style={styles.marketList}>
        {Array.from({ length: 5 }, (_, index) => (
          <View key={index} style={styles.marketRow}>
            <Skeleton width={56} height={56} radius={12} />
            <View style={styles.grow}>
              <Skeleton width={140} height={12} />
              <Skeleton width={100} height={10} />
            </View>
            <Skeleton width={44} height={12} />
          </View>
        ))}
      </View>
    </Frame>
  );
}

/** 연결된 서비스: ServiceRow 뼈대. 묶음 제목 자리 60 x 10, 줄은 아이콘 40 모서리 12, 글 줄 120 x 12 / 150 x 10, 오른쪽 버튼 자리 56 x 34 (둥근). 줄 위아래 10, 사이 12 */
export function ServiceListSkeleton() {
  return (
    <Frame testID="service-list-skeleton">
      <View style={styles.serviceList}>
        {[3, 2].map((rows, group) => (
          <View key={group} style={styles.serviceGroup}>
            <Skeleton width={60} height={10} />
            {Array.from({ length: rows }, (_, index) => (
              <View key={index} style={styles.marketRow}>
                <Skeleton width={40} height={40} radius={12} />
                <View style={styles.grow}>
                  <Skeleton width={120} height={12} />
                  <Skeleton width={150} height={10} />
                </View>
                <Skeleton width={56} height={34} radius={17} />
              </View>
            ))}
          </View>
        ))}
      </View>
    </Frame>
  );
}

/**
 * 상세 첫 불러오기 (공통, DR-92): 심부름 상세, 영수증, 열차표, 지갑, 권한 고치기가 모두 이 하나를 쓴다 (화면마다 따로 그리지 않는다).
 * 위 아이콘 56 모서리 16 + 제목 줄 160 x 16 + 부제 줄 110 x 11 (가운데, 사이 10), 회색 판(모서리 20) 안 이름 70 x 11과 값 90 x 11 네 줄,
 * 아래 버튼 자리 높이 54 (알약). 가운데 점(ContentLoading)은 대화 기록 첫 불러오기에만 남는다.
 */
export function DetailSkeleton() {
  return (
    <Frame testID="detail-skeleton">
      <View style={styles.detail}>
        <View style={styles.detailHead}>
          <Skeleton width={56} height={56} radius={16} />
          <Skeleton width={160} height={16} />
          <Skeleton width={110} height={11} />
        </View>
        <View testID="detail-skeleton-panel" style={styles.detailPanel}>
          {Array.from({ length: 4 }, (_, index) => (
            <View key={index} style={styles.detailLine}>
              <Skeleton width={70} height={11} />
              <Skeleton width={90} height={11} />
            </View>
          ))}
        </View>
        <View style={styles.detailButton}>
          <Skeleton width="100%" height={54} radius={27} />
        </View>
      </View>
    </Frame>
  );
}

const styles = StyleSheet.create({
  /** 심부름과 용이끼리: 목록 자리 옆 20, 위 6 (보드: 탭 아래 선 + 위 6) */
  errandList: { paddingHorizontal: 20, paddingTop: 6 },
  errandRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12 },
  peerRow: { flexDirection: "row", gap: 12, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: color.line },
  peerTexts: { gap: 7 },
  grow: { flexGrow: 1, flexShrink: 1, gap: 6 },
  right: { alignItems: "flex-end", gap: 6 },
  marketList: { paddingTop: 18, paddingHorizontal: 20 },
  marketRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10 },
  serviceList: { paddingTop: 8, paddingHorizontal: 20, gap: 16 },
  serviceGroup: { gap: 2 },
  /** 상세 (DR-96: 옆 20이 정본, 보드의 18은 틀렸다. 위 8, 머리 사이 10 위 18 아래 14, 판 안쪽 10 / 14 줄 위아래 6, 버튼 위 14) */
  detail: { paddingTop: 8, paddingHorizontal: 20 },
  detailHead: { alignItems: "center", gap: 10, paddingTop: 18, paddingBottom: 14 },
  detailPanel: { backgroundColor: color.surface, borderRadius: radius.card, paddingVertical: 10, paddingHorizontal: 14 },
  detailLine: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 6 },
  detailButton: { marginTop: 14 },
});
