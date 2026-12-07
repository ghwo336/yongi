import { useContext } from "react";
import { View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import { Text } from "../../Text";
import { color } from "../../tokens";
import { BlockButton } from "../../base/BlockButton";
import { useYongiTheme } from "../../base/theme";
import { BOTTOM_FALLBACK, CHECK, CHECK_STROKE, styles } from "./WebHelpBar.styles";

export type WebHelpBarProps = {
  state: "ask" | "shared";
  /** "내가 할 일" */
  myTaskLabel: string;
  myTask: string;
  /** "꽃용이가 할 일" */
  yongiTaskLabel: string;
  yongiTask: string;
  sharedTitle?: string;
  sharedDesc?: string;
  /** "이 화면에서 읽을 글이 없어요." (할 일 위 회색 한 줄) */
  note?: string;
  action: { label: string; onPress: () => void; busy?: boolean; disabled?: boolean };
};

/**
 * 웹뷰 아래 띠. 아래 여백은 기기 안전 영역 (안전 영역을 모르면 34).
 * ask: 할 일 두 줄 다음 버튼. shared: 꽃색 체크 + 제목 + 설명 + 버튼. 보낸 뒤 제목은 바로 읽어 준다 (live region).
 * 이 부품은 보내지 않는다. 눌렸다는 것만 알린다.
 */
export function WebHelpBar({ state, myTaskLabel, myTask, yongiTaskLabel, yongiTask, sharedTitle, sharedDesc, note, action }: WebHelpBarProps) {
  const theme = useYongiTheme();
  const insets = useContext(SafeAreaInsetsContext);
  return (
    <View testID="web-help-bar" style={[styles.bar, { paddingBottom: insets ? insets.bottom : BOTTOM_FALLBACK }]}>
      {state === "ask" ? (
        <>
          {note ? <Text style={styles.note}>{note}</Text> : null}
          <View testID="web-help-task" accessible accessibilityLabel={`${myTaskLabel}, ${myTask}`} style={styles.task}>
            <Text style={styles.taskLabel}>{myTaskLabel}</Text>
            <Text style={styles.taskText}>{myTask}</Text>
          </View>
          <View testID="web-help-task" accessible accessibilityLabel={`${yongiTaskLabel}, ${yongiTask}`} style={styles.task}>
            <Text style={styles.taskLabel}>{yongiTaskLabel}</Text>
            <Text style={styles.taskText}>{yongiTask}</Text>
          </View>
        </>
      ) : (
        <View testID="web-help-shared" accessible accessibilityLiveRegion="polite" accessibilityLabel={[sharedTitle, sharedDesc].filter(Boolean).join(", ")} style={styles.shared}>
          <Svg testID="web-help-check" width={CHECK} height={CHECK} viewBox="0 0 16 16" style={styles.check}>
            <Circle cx={8} cy={8} r={8} fill={theme.accent} />
            <Path d="M4.6 8.2 7 10.5l4.4-4.6" fill="none" stroke={color.bg} strokeWidth={CHECK_STROKE} strokeLinecap="round" strokeLinejoin="round" />
          </Svg>
          <View style={styles.sharedTexts}>
            {sharedTitle ? <Text style={styles.sharedTitle}>{sharedTitle}</Text> : null}
            {sharedDesc ? <Text style={styles.sharedDesc}>{sharedDesc}</Text> : null}
          </View>
        </View>
      )}
      <BlockButton label={action.label} onPress={action.onPress} busy={action.busy} disabled={action.disabled} />
    </View>
  );
}
