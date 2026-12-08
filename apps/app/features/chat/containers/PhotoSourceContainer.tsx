// design: PhotoSource.dc.html 2026-12-08c
import { ListGroup, MenuRow, Sheet, color, fontFamilyFor, fontSize } from "@yongi/ui";
import { StyleSheet, Text, View } from "react-native";
import { photos as copy } from "../../../copy/Photos";
import { usePhotoActions } from "../hooks/use-photo-actions";

/** 사진 보내기 시트 (photo-source.md): 앨범에서 고르기, 사진 찍기. 시트를 닫고 OS 창을 띄운다. */
export function PhotoSourceContainer() {
  const actions = usePhotoActions();
  return (
    <Sheet onClose={actions.close}>
      <View style={styles.body}>
        <Text accessibilityRole="header" style={styles.title}>
          {copy.sourceTitle}
        </Text>
        <ListGroup>
          <MenuRow icon="image" label={copy.sourceAlbum} chevron={false} onPress={actions.album} />
          <MenuRow icon="camera" label={copy.sourceCamera} chevron={false} onPress={actions.camera} />
        </ListGroup>
        <Text style={styles.hint}>{copy.sourceHint}</Text>
      </View>
    </Sheet>
  );
}

// DR-34: 임시. 시트 제목과 안내 글 부품이 packages/ui에 생기면 없어진다 (PhotoSource 보드: 제목 19/700, 안내 13/19 muted).
const styles = StyleSheet.create({
  body: { gap: 14 },
  title: { fontFamily: fontFamilyFor("700"), fontSize: 19, color: color.ink },
  hint: { fontFamily: fontFamilyFor("400"), fontSize: fontSize.sub2, lineHeight: 19, color: color.muted },
});
