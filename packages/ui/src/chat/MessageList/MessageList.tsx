import { useEffect, useRef } from "react";
import type { ReactNode, Ref } from "react";
import { AccessibilityInfo, FlatList, View } from "react-native";
import type { NativeScrollEvent, NativeSyntheticEvent } from "react-native";
import { styles } from "./MessageList.styles";

export type MessageListProps<T> = {
  /** 맨 아래(가장 새) 항목이 첫째. 아래부터 쌓인다. */
  items: T[];
  renderItem: (item: T) => ReactNode;
  keyOf: (item: T) => string;
  onEndReached?: () => void;
  /**
   * 새로 들어온 항목을 한 번 읽어 줄 글. 컨테이너가 새 용이 말에만 글을 주고, 통화 자막처럼 제자리에서
   * 바뀌는 항목은 undefined를 준다 (그런 항목은 읽지 않는다). 처음 그린 항목은 읽지 않는다.
   * 목록 전체를 live region으로 두지 않는다: Android에서 제자리 갱신이 하나씩 읽힌다.
   */
  announceOf?: (item: T) => string | undefined;
  /** 맨 위 끝(오래된 쪽) 자리. 옛 기록을 가져오는 동안 가운데 점 (StateLoading 보드 "목록 다음 쪽"). 글은 없다. */
  footer?: ReactNode;
  /** 스크롤 제어용 (탭 다시 누르면 맨 아래로: `scrollToOffset({ offset: 0 })`, 뒤집힌 목록이라 0이 맨 아래). */
  listRef?: Ref<FlatList<T>>;
  /**
   * 맨 아래인지가 바뀔 때만 한 번 부른다 (뒤집힌 목록이라 `contentOffset.y <= 4`가 맨 아래). 처음 그릴 때는 맨 아래로 본다.
   * 컨테이너가 입력창 위 흐림을 위로 올려 볼 때만 보이게 하려고 쓴다 (ChatBottomFade 보드, DR-84).
   */
  onAtBottomChange?: (atBottom: boolean) => void;
  /**
   * 이웃한 두 항목이 같은 메시지의 조각인지 (사진 말풍선과 그 글, DR-86). 참이면 둘 사이 간격이 16이 아니라 4다.
   * 두 항목의 순서는 상관없다 (맞붙은 두 항목을 둘 다 본다). 없으면 모든 사이가 16.
   */
  sameMessage?: (a: T, b: T) => boolean;
  /** 손을 뗀 뒤 목록이 관성으로 스크롤하는 동안 (탭 밀기가 이 동안 시작되지 않게 컨테이너가 알린다, DR-87). 멈추면 End. */
  onMomentumScrollBegin?: () => void;
  onMomentumScrollEnd?: () => void;
  /**
   * `scrollToIndex`가 아직 그리지 않은 항목 때문에 못 갔을 때 (DR-93 "확인하러 가기": 확인 카드까지 스크롤). 컨테이너가 평균 길이로 가까이 간 뒤 다시 부른다.
   * 항목 높이를 미리 알 수 없는 목록이라 `getItemLayout` 대신 이것을 쓴다.
   */
  onScrollToIndexFailed?: (info: { index: number; highestMeasuredFrameIndex: number; averageItemLength: number }) => void;
};

/** 맨 아래로 보는 경계 (ChatBottomFade 보드, DR-84) */
export const AT_BOTTOM_EDGE = 4;

/** 대화 목록. FlatList inverted라 아래부터 쌓이고, 카드와 말풍선을 섞어 그린다. 제네릭 (ChatItem은 앱이 가진다). */
export function MessageList<T>({ items, renderItem, keyOf, onEndReached, announceOf, footer, listRef, onAtBottomChange, sameMessage, onMomentumScrollBegin, onMomentumScrollEnd, onScrollToIndexFailed }: MessageListProps<T>) {
  const atBottom = useRef(true);
  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>): void => {
    const next = event.nativeEvent.contentOffset.y <= AT_BOTTOM_EDGE;
    if (next === atBottom.current) return;
    atBottom.current = next;
    onAtBottomChange?.(next);
  };
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    const known = seen.current;
    seen.current = new Set(items.map(keyOf));
    if (known === null || !announceOf) return;
    for (const item of items) {
      if (known.has(keyOf(item))) continue;
      const text = announceOf(item);
      if (text) AccessibilityInfo.announceForAccessibility(text);
    }
    // 항목이 바뀔 때만 본다 (renderItem, keyOf, announceOf는 매번 새로 만들어질 수 있다)
  }, [items]);
  return (
    <FlatList<T>
      ref={listRef}
      testID="message-list"
      inverted
      data={items}
      keyExtractor={keyOf}
      renderItem={({ item }) => <>{renderItem(item)}</>}
      ItemSeparatorComponent={({ leadingItem }: { leadingItem?: T }) => {
        // 리스트는 앞 항목(leadingItem)만 알려 준다. 다음 항목은 items에서 찾는다.
        const at = leadingItem === undefined ? -1 : items.indexOf(leadingItem);
        const next = at >= 0 ? items[at + 1] : undefined;
        const same = sameMessage !== undefined && leadingItem !== undefined && next !== undefined && sameMessage(leadingItem, next);
        return <View testID="message-list-separator" style={same ? styles.separatorSame : styles.separator} />;
      }}
      contentContainerStyle={styles.content}
      onEndReached={onEndReached}
      onScroll={onScroll}
      scrollEventThrottle={16}
      {...(onMomentumScrollBegin !== undefined ? { onMomentumScrollBegin } : {})}
      {...(onMomentumScrollEnd !== undefined ? { onMomentumScrollEnd } : {})}
      {...(onScrollToIndexFailed !== undefined ? { onScrollToIndexFailed } : {})}
      {...(footer !== undefined ? { ListFooterComponent: <>{footer}</> } : {})}
    />
  );
}
