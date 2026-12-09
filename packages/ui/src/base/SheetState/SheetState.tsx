import { Pressable, View } from "react-native";
import { opacity } from "../../tokens";
import { Text } from "../../Text";
import { Icon } from "../Icon";
import { PulseDots } from "../PulseDots";
import { styles } from "./SheetState.styles";

export type SheetLoadingProps = {
  /** 점 아래 글 ("불러오는 중") */
  label: string;
};

/** 시트 안에서 글을 기다리는 모양 (MoreStates 보드). 내용 자리 가운데 PulseDots와 한 줄. 읽을 때는 busy. */
export function SheetLoading({ label }: SheetLoadingProps) {
  return (
    <View testID="sheet-loading" accessible accessibilityLabel={label} accessibilityState={{ busy: true }} style={styles.loading}>
      <PulseDots size={8} count={3} tone="muted" />
      <Text style={styles.text}>{label}</Text>
    </View>
  );
}

export type SheetFailProps = {
  /** 아이콘 아래 글 ("못 불러왔어요") */
  label: string;
  retryLabel: string;
  onRetry: () => void;
  /** 끊김이면 다시 시도를 누를 수 없다 */
  disabled?: boolean;
};

/** 시트 안에서 글을 못 받은 모양 (MoreStates 보드). 아이콘, 한 줄, "다시 시도". 자동으로 다시 하지 않는다. 글은 나타날 때 한 번 읽어 준다. */
export function SheetFail({ label, retryLabel, onRetry, disabled }: SheetFailProps) {
  return (
    <View testID="sheet-fail" style={styles.fail}>
      <Icon name="info" size={26} color="muted" strokeWidth={1.8} />
      <Text accessibilityLiveRegion="polite" style={styles.text}>
        {label}
      </Text>
      <Pressable accessibilityRole="button" accessibilityLabel={retryLabel} accessibilityState={{ disabled: Boolean(disabled) }} disabled={disabled} onPress={onRetry} style={({ pressed }) => [styles.retryHit, pressed && !disabled ? { opacity: opacity.pressed } : null]}>
        <Text style={[styles.retry, disabled ? styles.retryDisabled : null]}>{retryLabel}</Text>
      </Pressable>
    </View>
  );
}
