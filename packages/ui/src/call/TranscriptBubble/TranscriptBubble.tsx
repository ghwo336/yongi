import { View } from "react-native";
import { Text } from "../../Text";
import { useYongiTheme } from "../../base/theme";
import { styles } from "./TranscriptBubble.styles";

export type TranscriptBubbleProps = {
  side: "yongi" | "other";
  text: string;
  speakerLabel: string;
};

/** 통화 자막. 용이 쪽은 오른쪽 연한 꽃색, 상대 쪽은 왼쪽 회색. 읽을 때 speakerLabel이 앞에 붙는다. 가린 값은 받은 그대로. */
export function TranscriptBubble({ side, text, speakerLabel }: TranscriptBubbleProps) {
  const theme = useYongiTheme();
  const yongi = side === "yongi";
  return (
    <View
      testID="transcript-bubble"
      accessible
      accessibilityLabel={`${speakerLabel}: ${text}`}
      style={[styles.bubble, yongi ? styles.yongi : styles.other, yongi ? { backgroundColor: theme.accentTint } : null]}
    >
      <Text style={styles.text}>{text}</Text>
    </View>
  );
}
