import { useEffect } from "react";
import { AccessibilityInfo, Image, Platform, Pressable, ScrollView } from "react-native";
import { Text } from "../../Text";
import { Icon } from "../../base/Icon";
import { PulseDots } from "../../base/PulseDots";
import Svg, { Circle, Path } from "react-native-svg";
import { color, size } from "../../tokens";
import { styles } from "./PhotoStrip.styles";

export type PhotoStripProps = {
  photos: { url: string; uploading?: boolean; failed?: boolean }[];
  canAdd?: boolean;
  onAdd?: () => void;
  onOpen?: (index: number) => void;
  onRetry?: (index: number) => void;
  help?: string;
  addLabel: string;
  /** 사진 칸을 읽는 글 ("사진 3" 같은 글은 쓰는 쪽이 만든다). 올리는 중, 실패도 글에 담는다. */
  photoLabel: (n: number, state: "ready" | "uploading" | "failed") => string;
};

/**
 * 사진 칸 줄. 끝에 점선 더하기 칸과 옆 도움말을 둘 수 있다. 줄이 넘치면 가로로 민다.
 * 사진을 줄이고 위치 정보를 지우는 일은 서버가 한다. 이 부품은 받은 주소를 그린다.
 */
export function PhotoStrip({ photos, canAdd, onAdd, onOpen, onRetry, help, addLabel, photoLabel }: PhotoStripProps) {
  const failedKey = photos.map((photo, index) => (photo.failed ? index : -1)).filter((index) => index >= 0).join(",");
  useEffect(() => {
    // 올리기 실패는 iOS에서 읽어 준다 (Android는 칸의 live region)
    if (Platform.OS !== "ios" || failedKey === "") return;
    for (const index of failedKey.split(",")) AccessibilityInfo.announceForAccessibility(photoLabel(Number(index) + 1, "failed"));
    // photoLabel은 매번 새로 만들어질 수 있어 실패 목록이 바뀔 때만 읽는다
  }, [failedKey]);
  return (
    <ScrollView testID="photo-strip" style={styles.scroll} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      {photos.map((photo, index) => {
        const press = photo.failed ? () => onRetry?.(index) : () => onOpen?.(index);
        const pressable = !photo.uploading && (photo.failed ? Boolean(onRetry) : Boolean(onOpen));
        const state = photo.uploading ? "uploading" : photo.failed ? "failed" : "ready";
        return (
          <Pressable
            key={index}
            testID="photo-cell"
            accessibilityRole={pressable ? "button" : "image"}
            accessibilityLabel={photoLabel(index + 1, state)}
            accessibilityLiveRegion={photo.failed ? "polite" : "none"}
            accessibilityState={{ busy: Boolean(photo.uploading) }}
            disabled={photo.uploading}
            onPress={press}
            style={[styles.cell, photo.uploading ? styles.uploading : null, photo.failed ? styles.failed : null]}
          >
            {photo.uploading ? (
              <PulseDots size={6} count={3} tone="muted" />
            ) : photo.failed ? (
              <Svg width={size.icon[6]} height={size.icon[6]} viewBox="0 0 24 24" fill="none" stroke={color.danger} strokeWidth={2} strokeLinecap="round" accessible={false}>
                <Path d="M12 8v5M12 16v.5" />
                <Circle cx="12" cy="12" r="9" />
              </Svg>
            ) : (
              <Image source={{ uri: photo.url }} accessible={false} style={styles.image} />
            )}
          </Pressable>
        );
      })}
      {canAdd ? (
        <Pressable accessibilityRole="button" accessibilityLabel={addLabel} onPress={onAdd} style={styles.add}>
          <Icon name="plus" size={size.icon[4]} color="muted" />
        </Pressable>
      ) : null}
      {help ? <Text style={styles.help}>{help}</Text> : null}
    </ScrollView>
  );
}
