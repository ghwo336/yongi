import { FloatingTabBar } from "@yongi/ui";
import type { ComponentProps } from "react";
import { StyleSheet, View } from "react-native";
import { useTabPagerZone } from "../../layout/tab-pager/pager-context";
import { home } from "../../../copy/Home";
import { usePeerNeeds } from "../../peers/hooks/use-peers";

type Tab = ComponentProps<typeof FloatingTabBar>["active"];

/** 시안 Home 보드: 메뉴바는 바닥에서 26 위, 가운데. */
const BOTTOM = 26;

/** 화면이 있는 탭 (나머지 탭은 그 단계의 화면이 생길 때까지 눌러도 아무 일 없다: 내 권한은 단계 8, 나는 나 화면과 함께) */
export const AVAILABLE_TABS: readonly Tab[] = ["chat", "errands", "peers", "perms", "me"];

/**
 * 떠 있는 메뉴바 (탭 틀). 지금 탭은 `active`(탭 라우터가 알려 준다), 누르면 `onSelect`(그 탭 라우트로 간다).
 * 화면이 없는 탭은 눌러도 아무 일 없다.
 */
export function ChatTabBarContainer({ active = "chat", onSelect }: { active?: Tab; onSelect?: (tab: Tab) => void }) {
  // 메뉴바 자리에서 시작한 손길은 탭 밀기가 아니다 (누르기 자리, DR-87)
  const zone = useTabPagerZone();
  // 용이끼리 탭 점: 내 확인이 필요한 이야기가 있으면 (읽기 실패면 켜지 않는다)
  const peerNeeds = usePeerNeeds();
  return (
    <View pointerEvents="box-none" style={styles.dock} {...zone}>
      <FloatingTabBar
        active={active}
        badge={peerNeeds ? "peers" : undefined}
        badgeLabel={home.peersBadgeLabel}
        labels={home.tabLabels}
        positionLabel={home.tabPosition}
        onSelect={(tab) => {
          if (AVAILABLE_TABS.includes(tab)) onSelect?.(tab);
        }}
      />
    </View>
  );
}

// DR-34: 임시. 화면 틀과 제목, 설명 부품이 packages/ui에 생기면 이 스타일은 없어진다 (시안 보드 값 그대로).
const styles = StyleSheet.create({ dock: { position: "absolute", left: 0, right: 0, bottom: BOTTOM } });
