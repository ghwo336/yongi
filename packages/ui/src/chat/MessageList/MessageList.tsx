import { useEffect, useRef } from "react";
import type { ReactNode, Ref } from "react";
import { AccessibilityInfo, FlatList, View } from "react-native";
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
};

/** 대화 목록. FlatList inverted라 아래부터 쌓이고, 카드와 말풍선을 섞어 그린다. 제네릭 (ChatItem은 앱이 가진다). */
export function MessageList<T>({ items, renderItem, keyOf, onEndReached, announceOf, footer, listRef }: MessageListProps<T>) {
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
      ItemSeparatorComponent={() => <View style={styles.separator} />}
      contentContainerStyle={styles.content}
      onEndReached={onEndReached}
      {...(footer !== undefined ? { ListFooterComponent: <>{footer}</> } : {})}
    />
  );
}
