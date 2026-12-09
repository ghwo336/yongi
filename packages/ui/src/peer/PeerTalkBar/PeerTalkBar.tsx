import { useContext } from "react";
import { Pressable, View } from "react-native";
import Animated from "react-native-reanimated";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import { Text } from "../../Text";
import { Icon } from "../../base/Icon";
import { useYongiTheme } from "../../base/theme";
import { usePressScale } from "../../base/FloatingTabBar/usePressScale";
import { TALK_ICON, styles } from "./PeerTalkBar.styles";

export type PeerTalkBarProps = {
  /** "꽃용이에게 말하기" */
  label: string;
  onTalk: () => void;
  /** 내 확인이 필요할 때 위에 알림 판. 돈 버튼이 아니라 대화의 확인 카드로 가는 이동이다. */
  needs?: { title: string; body: string; action: string; onPress: () => void };
};

/** 이야기 화면 아래 띠. 끊겨도 말하기는 된다 (이동이라). 끝난 이야기에서는 쓰는 쪽이 그리지 않는다. 돈 버튼 없음. */
export function PeerTalkBar({ label, onTalk, needs }: PeerTalkBarProps) {
  const theme = useYongiTheme();
  const insets = useContext(SafeAreaInsetsContext);
  const talkPress = usePressScale();
  const actionPress = usePressScale();
  return (
    <View testID="peer-talk-bar" style={[styles.bar, { paddingBottom: Math.max(10, insets?.bottom ?? 0) }]}>
      {needs ? (
        <View testID="peer-talk-needs" style={[styles.needs, { backgroundColor: theme.accentTint }]}>
          <View accessible accessibilityLabel={needs.title + " " + needs.body} style={styles.needsTexts}>
            <Text style={styles.needsTitle}>{needs.title}</Text>
            <Text style={styles.needsBody}>{needs.body}</Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={needs.action} onPress={needs.onPress} onPressIn={actionPress.onPressIn} onPressOut={actionPress.onPressOut}>
            <Animated.View style={[styles.action, actionPress.style]}>
              <Text style={styles.actionText}>{needs.action}</Text>
            </Animated.View>
          </Pressable>
        </View>
      ) : null}
      <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onTalk} onPressIn={talkPress.onPressIn} onPressOut={talkPress.onPressOut}>
        <Animated.View testID="peer-talk-pill" style={[styles.talk, talkPress.style]}>
          <Icon name="chat" size={TALK_ICON} />
          <Text style={styles.talkText}>{label}</Text>
        </Animated.View>
      </Pressable>
    </View>
  );
}
