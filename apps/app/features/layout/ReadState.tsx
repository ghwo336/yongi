import { PillButton, PulseDots, color, fontFamily, fontSize, useSkeletonGate } from "@yongi/ui";
import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { common } from "../../copy/common";
import { useOnline } from "../net/use-online";

/** 기다림이 이 시간을 넘으면 내용 자리에 점 (waiting-and-failure.md "불러오기"). 그 안에 끝나면 아무것도 안 보인다. */
export const LOADING_AFTER_MS = 300;

/** 첫 읽기 기다림 (StateLoading 보드): 내용 자리 가운데 PulseDots, 글 없음. 읽을 때는 "기다리는 중" (`accessibilityState.busy`). */
export function ContentLoading() {
  return (
    <View testID="content-loading" accessible accessibilityLabel={common.waiting} accessibilityState={{ busy: true }} style={styles.center}>
      <PulseDots size={8} count={3} tone="accent" />
    </View>
  );
}

/** 읽기 실패 (StateFail 보드): 한 줄과 "다시 시도". 끊김이면 버튼 비활성. 글은 나타날 때 한 번 읽어 준다. */
export function ContentFail({ onRetry }: { onRetry: () => void }) {
  const online = useOnline();
  return (
    <View testID="content-fail" style={styles.center}>
      <Text accessibilityLiveRegion="polite" style={styles.failText}>
        {common.loadFailed}
      </Text>
      <PillButton kind="secondary" size="md" label={common.retry} disabled={!online} onPress={onRetry} />
    </View>
  );
}

export function useAfterDelay(active: boolean, ms: number): boolean {
  const [passed, setPassed] = useState(false);
  useEffect(() => {
    if (!active) {
      setPassed(false);
      return;
    }
    const timer = setTimeout(() => setPassed(true), ms);
    return () => clearTimeout(timer);
  }, [active, ms]);
  return passed;
}

type ReadQuery = { isPending: boolean; isError: boolean; isFetching?: boolean; refetch: () => unknown };

/**
 * 화면 내용 자리의 읽기 상태 (StateLoading, StateFail 보드, 모든 읽기 화면이 같다): 데이터가 있으면 그것(캐시 포함, 표시 없음),
 * 없이 기다리면 300ms 뒤 점(`skeleton`을 주면 그 뼈대), 자동 재시도(읽기 3번)까지 실패하면 "불러오지 못했어요"와 "다시 시도".
 * 화면 틀(제목, 탭, 머리, 메뉴바)은 부르는 쪽이 그대로 둔다.
 */
export function ReadState({ query, hasData, skeleton, children }: { query: ReadQuery; hasData: boolean; skeleton?: ReactNode; children: ReactNode }) {
  // 다시 시도 중(실패 뒤 다시 읽는 중)도 처음 기다림과 같은 모양이다 (StateFail 보드 "다시 시도 중")
  const retrying = query.isError && query.isFetching === true;
  const waiting = (query.isPending || retrying) && !hasData;
  const slow = useAfterDelay(waiting, LOADING_AFTER_MS);
  // 모양을 아는 목록은 가운데 점 대신 뼈대 (DR-91): 300ms를 넘어야 뜨고, 한 번 뜨면 데이터가 와도 최소 500ms 둔다
  const holdSkeleton = useSkeletonGate(waiting && skeleton !== undefined);
  if (skeleton !== undefined && holdSkeleton) return <>{skeleton}</>;
  if (hasData) return <>{children}</>;
  if (query.isError && !retrying) return <ContentFail onRetry={() => void query.refetch()} />;
  if (skeleton !== undefined) return null;
  return slow ? <ContentLoading /> : null;
}

// DR-34: 임시. 화면 틀과 제목, 설명 부품이 packages/ui에 생기면 이 스타일은 없어진다 (시안 보드 값 그대로: StateFail 글 15 ink).
const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12 },
  failText: { fontFamily, fontSize: fontSize.body, color: color.ink },
});
