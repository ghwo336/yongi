// design: PhotoCameraDenied.dc.html 2026-12-08c
import { BlockButton, IconBox, Sheet, TextButton, color, fontFamilyFor, fontSize } from "@yongi/ui";
import { StyleSheet, Text, View } from "react-native";
import { photos as copy } from "../../../copy/Photos";
import { usePhotoActions } from "../hooks/use-photo-actions";

/**
 * 카메라 권한 꺼짐 시트 (photo-camera-denied.md): 설정 열기, 앨범에서 고르기.
 * 설정에서 돌아와도 카메라를 자동으로 열지 않는다 (사용자가 다시 누른다).
 */
export function PhotoCameraDeniedContainer() {
  const actions = usePhotoActions();
  return (
    <Sheet onClose={actions.close}>
      <View style={styles.body}>
        <IconBox icon="cameraOff" size={48} />
        <View style={styles.text}>
          <Text accessibilityRole="header" style={styles.title}>
            {copy.deniedTitle}
          </Text>
          <Text style={styles.copy}>{copy.deniedBody}</Text>
        </View>
        <View style={styles.buttons}>
          <BlockButton label={copy.deniedSettings} size="sheet" onPress={actions.openSettings} />
          <TextButton label={copy.deniedAlbum} tone="ink" onPress={actions.album} />
        </View>
      </View>
    </Sheet>
  );
}

// DR-34: 임시 (PhotoCameraDenied 보드: 안 간격 18, 제목 19/700 아래 6, 본문 15/22 muted, 버튼 사이 4).
const styles = StyleSheet.create({
  body: { gap: 18 },
  text: { gap: 6 },
  title: { fontFamily: fontFamilyFor("700"), fontSize: 19, color: color.ink },
  copy: { fontFamily: fontFamilyFor("400"), fontSize: fontSize.body, lineHeight: 22, color: color.muted },
  buttons: { gap: 4 },
});
