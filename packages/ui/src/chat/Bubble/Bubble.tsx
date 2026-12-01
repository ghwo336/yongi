import type { ReactNode } from "react";
import { View } from "react-native";
import { Text } from "../../Text";
import { useYongiTheme } from "../../base/theme";
import { color } from "../../tokens";
import { MAX_WIDTH, styles } from "./Bubble.styles";

export type BubbleProps = {
  from: "me" | "yongi";
  text: string;
  speakerLabel: string;
  footnote?: string;
  children?: ReactNode;
};

/** 말풍선. 나(오른쪽, accent 바탕 흰 글자), 용이(왼쪽, surface 바탕). 마크다운 없이 받은 글 그대로. 읽을 때 speakerLabel이 앞에 붙는다. */
export function Bubble({ from, text, speakerLabel, footnote, children }: BubbleProps) {
  const theme = useYongiTheme();
  const me = from === "me";
  const maxWidth = me ? MAX_WIDTH.me : children ? MAX_WIDTH.yongiWithChildren : MAX_WIDTH.yongi;
  return (
    <View style={[styles.wrap, me ? styles.wrapMe : styles.wrapYongi]}>
      <View
        testID="bubble"
        style={[styles.bubble, { maxWidth, backgroundColor: me ? theme.accent : color.surface }]}
      >
        <Text accessibilityLabel={`${speakerLabel}: ${text}`} style={[styles.text, me ? styles.textMe : styles.textYongi]}>
          {text}
        </Text>
        {children}
      </View>
      {footnote ? <Text style={styles.footnote}>{footnote}</Text> : null}
    </View>
  );
}
