import { Image, Pressable, View } from "react-native";
import { Icon } from "../../base/Icon";
import { PulseDots } from "../../base/PulseDots";
import {
  REMOVE_HIT_SLOP,
  REMOVE_ICON,
  REMOVE_ICON_STROKE,
  RETRY_ICON,
  RETRY_ICON_STROKE,
  styles,
} from "./PhotoThumb.styles";

export type PhotoThumbProps = {
  /** 기기 안 주소 (올리기 전 사본) */
  uri: string;
  state: "uploading" | "done" | "failed";
  /** "사진 2" */
  label: string;
  /** "빼기" */
  removeLabel: string;
  /** "다시 올리기" */
  retryLabel: string;
  onRemove: () => void;
  /** failed일 때만 부른다 */
  onRetry: () => void;
  /** 끊김: 다시 올리기는 안 되고 빼기만 된다 */
  disabled?: boolean;
};

/**
 * 미리 보기 칸 하나 (입력창 위 PhotoTray 안). 올리는 중에는 흰 덮개와 점, 실패하면 다시 아이콘과 빨간 테두리.
 * 칸을 눌러 다시 올리는 것은 사람이 누를 때만이다 (자동 재시도 없음).
 */
export function PhotoThumb({ uri, state, label, removeLabel, retryLabel, onRemove, onRetry, disabled }: PhotoThumbProps) {
  const failed = state === "failed";
  const retryable = failed && !disabled;
  const body = (
    <>
      <View style={styles.frame}>
        <Image testID="photo-thumb-image" source={{ uri }} accessible={false} resizeMode="cover" style={styles.image} />
        {state === "uploading" ? (
          <>
            <View testID="photo-thumb-veil" style={[styles.veil, styles.veilUploading]} />
            <View style={styles.center}>
              <PulseDots size={6} count={3} tone="muted" />
            </View>
          </>
        ) : null}
        {failed ? (
          <>
            <View testID="photo-thumb-veil" style={[styles.veil, styles.veilFailed]} />
            <View style={styles.center}>
              <Icon name="refresh" size={RETRY_ICON} color="danger" strokeWidth={RETRY_ICON_STROKE} />
            </View>
          </>
        ) : null}
      </View>
      <View testID="photo-thumb-ring" pointerEvents="none" style={[styles.ring, failed ? styles.ringFailed : null]} />
    </>
  );
  return (
    <View testID="photo-thumb" style={styles.wrap}>
      {retryable ? (
        <Pressable
          testID="photo-thumb-cell"
          accessibilityRole="button"
          accessibilityLabel={`${label}, ${retryLabel}`}
          onPress={onRetry}
          style={styles.fill}
        >
          {body}
        </Pressable>
      ) : (
        <View
          testID="photo-thumb-cell"
          accessible
          accessibilityRole="image"
          accessibilityLabel={label}
          accessibilityState={{ busy: state === "uploading" }}
          style={styles.fill}
        >
          {body}
        </View>
      )}
      <Pressable
        testID="photo-thumb-remove"
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${removeLabel}`}
        onPress={onRemove}
        hitSlop={REMOVE_HIT_SLOP}
        style={({ pressed }) => [styles.remove, pressed ? styles.removePressed : null]}
      >
        <Icon name="close" size={REMOVE_ICON} color="bg" strokeWidth={REMOVE_ICON_STROKE} />
      </Pressable>
    </View>
  );
}
