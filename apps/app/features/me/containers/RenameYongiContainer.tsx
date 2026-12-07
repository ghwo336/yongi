import { BlockButton, ScreenFrame, TextField, TopBar, YongiAvatar, useYongiTheme } from "@yongi/ui";
import { AppError } from "@yongi/shared";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { renameYongi as copy } from "../../../copy/Me";
import { KeyboardAvoider } from "../../../lib/keyboard";
import { useOnline } from "../../net/use-online";
import { meKey, useMe, useUpdateMe } from "../hooks/use-me";

/** 글자 수는 서버와 같게 센다: 앞뒤 공백을 떼고, 이모지 한 개도 한 자 (코드 포인트). */
export function nameLength(name: string): number {
  return [...name.trim()].length;
}

/**
 * 용이 이름 바꾸기 (RenameYongi, DR-65). 이름 칸은 지금 이름이 채워져 있다. 2~12자일 때만 저장이 켜진다.
 * 저장은 응답을 받은 뒤에 뒤로 간다 (낙관적으로 먼저 바꾸지 않는다). 서버가 거절하면 칸 아래에 서버 글, 화면은 그대로.
 * 저장하면 me 읽기 캐시를 다시 읽게 해서 대화 머리, 입력창 안내, 나 탭의 새 이름이 모두 따라온다.
 */
export function RenameYongiContainer() {
  const router = useRouter();
  const online = useOnline();
  const me = useMe();
  const update = useUpdateMe();
  const queryClient = useQueryClient();
  const theme = useYongiTheme();
  const current = me.data?.user.yongiName ?? "";
  const species = me.data?.user.species;
  const [draft, setDraft] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const value = draft ?? current;
  const length = nameLength(value);
  const valid = length >= copy.NAME_MIN && length <= copy.NAME_MAX;

  const save = async (): Promise<void> => {
    if (saving || !valid || !online) return;
    setSaving(true);
    setError(undefined);
    try {
      // 바꾸지 않았으면 서버를 부르지 않고 돌아간다
      if (value.trim() !== current) {
        await update.mutateAsync({ yongiName: value.trim() });
        await queryClient.invalidateQueries({ queryKey: meKey });
      }
      router.back();
    } catch (caught) {
      if (caught instanceof AppError && caught.code === "VALIDATION" && caught.field === "yongiName") setError(caught.message || copy.rejected);
    } finally {
      setSaving(false);
    }
  };

  return (
    <KeyboardAvoider>
      <ScreenFrame
        gap={20}
        topPad={8}
        side={20}
        head={<TopBar title={copy.title} backLabel={copy.back} onBack={() => router.back()} />}
        bottom={<BlockButton label={copy.save} busy={saving} disabled={!valid || !online} onPress={() => void save()} />}
      >
        {species ? (
          <View style={styles.avatar}>
            {/* 시안: 바탕 원 88, 그림 60. 부품 YongiAvatar에 60과 88 tint가 없어 임시로 감싼다 (보고서의 부품 변경) */}
            <View style={[styles.disc, { backgroundColor: theme.accentTint }]}>
              <YongiAvatar species={species} size={64} />
            </View>
          </View>
        ) : null}
        <TextField label={copy.label} value={value} onChangeText={(text) => { setDraft(text); setError(undefined); }} help={copy.help} {...(error !== undefined ? { error } : {})} />
      </ScreenFrame>
    </KeyboardAvoider>
  );
}

// DR-34: 임시. 시안 RenameYongi 값 그대로 (바탕 원 88).
const styles = StyleSheet.create({
  avatar: { alignItems: "center", paddingTop: 8, paddingBottom: 4 },
  disc: { width: 88, height: 88, borderRadius: 44, alignItems: "center", justifyContent: "center" },
});
