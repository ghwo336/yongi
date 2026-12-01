import type { ReactNode } from "react";
import { FlatList, View } from "react-native";
import { styles } from "./MessageList.styles";

export type MessageListProps<T> = {
  /** 맨 아래(가장 새) 항목이 첫째. 아래부터 쌓인다. */
  items: T[];
  renderItem: (item: T) => ReactNode;
  keyOf: (item: T) => string;
  onEndReached?: () => void;
};

/** 대화 목록. FlatList inverted라 아래부터 쌓이고, 카드와 말풍선을 섞어 그린다. 제네릭 (ChatItem은 앱이 가진다). */
export function MessageList<T>({ items, renderItem, keyOf, onEndReached }: MessageListProps<T>) {
  return (
    <FlatList<T>
      testID="message-list"
      inverted
      data={items}
      keyExtractor={keyOf}
      renderItem={({ item }) => <>{renderItem(item)}</>}
      ItemSeparatorComponent={() => <View style={styles.separator} />}
      contentContainerStyle={styles.content}
      onEndReached={onEndReached}
      accessibilityLiveRegion="polite"
    />
  );
}
