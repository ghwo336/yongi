import { Image, Pressable, ScrollView, View } from "react-native";
import { Text } from "../../Text";
import { Icon } from "../../base/Icon";
import { PulseDots } from "../../base/PulseDots";
import { styles } from "./PhotoStrip.styles";

export type PhotoStripProps = {
  photos: { url: string; uploading?: boolean; failed?: boolean }[];
  canAdd?: boolean;
  onAdd?: () => void;
  onOpen?: (index: number) => void;
  onRetry?: (index: number) => void;
  help?: string;
  addLabel: string;
};

/**
 * 사진 칸 줄. 끝에 점선 더하기 칸과 옆 도움말을 둘 수 있다. 줄이 넘치면 가로로 민다.
 * 사진을 줄이고 위치 정보를 지우는 일은 서버가 한다. 이 부품은 받은 주소를 그린다.
 * 읽는 이름은 사진 번호만 있다 ("사진" 낱말을 받는 props가 없다, 디자인 요청 대상).
 */
export function PhotoStrip({ photos, canAdd, onAdd, onOpen, onRetry, help, addLabel }: PhotoStripProps) {
  return (
    <ScrollView testID="photo-strip" horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      {photos.map((photo, index) => {
        const press = photo.failed ? () => onRetry?.(index) : () => onOpen?.(index);
        return (
          <Pressable
            key={index}
            testID="photo-cell"
            accessibilityRole="image"
            accessibilityLabel={String(index + 1)}
            accessibilityState={{ busy: Boolean(photo.uploading) }}
            disabled={photo.uploading}
            onPress={press}
            style={[styles.cell, photo.failed ? styles.failed : null]}
          >
            <Image source={{ uri: photo.url }} accessible={false} style={styles.image} />
            {photo.uploading ? (
              <View style={{ position: "absolute" }}>
                <PulseDots size={8} count={3} tone="accent" />
              </View>
            ) : null}
          </Pressable>
        );
      })}
      {canAdd ? (
        <Pressable accessibilityRole="button" accessibilityLabel={addLabel} onPress={onAdd} style={styles.add}>
          <Icon name="plus" size={20} color="muted" />
        </Pressable>
      ) : null}
      {help ? <Text style={styles.help}>{help}</Text> : null}
    </ScrollView>
  );
}
