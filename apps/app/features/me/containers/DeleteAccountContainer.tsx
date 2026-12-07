import { BlockButton, ListGroup, StackedRow, TextButton, TopBar, color, fontFamily, fontSize } from "@yongi/ui";
import { useRouter } from "expo-router";
import { useRef, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { deleteAccount as copy } from "../../../copy/DeleteAccount";
import { useOnline } from "../../net/use-online";
import { useBackAction } from "../../onboarding/hooks/use-back-action";
import { useDeleteAccountPrepare } from "../../sign/hooks";
import { useSignStore } from "../../sign/sign-store";

/**
 * 계정 지우기 (delete-account.md): 이 화면이 확인이다 (확인 창을 또 띄우지 않는다). 지워지는 것과 남는 것을 보이고
 * "계정 지우기"를 누르면 prepare(체인 멈춤 서명) 뒤 서명 화면으로 간다. 지우기(`DELETE /me`)와 Start로 가기는 서명 화면이 한다.
 * 진행 중 심부름이 있어 서버가 거절하면 화면 그대로 (한 줄 안내 문구는 시안에 없다, 보고). 서명을 취소하면 이 화면으로 돌아온다.
 * 같은 버튼을 다시 누르면 prepare부터 다시. 지우는 중에는 닫기를 막는다.
 */
export function DeleteAccountContainer() {
  const router = useRouter();
  const online = useOnline();
  const prepare = useDeleteAccountPrepare();
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const sending = useRef(false);

  const closeRef = useRef<() => void>(() => undefined);
  const { release } = useBackAction(() => closeRef.current());
  const close = (): void => {
    if (sending.current) return;
    release();
    router.back();
  };
  closeRef.current = close;

  const run = async (): Promise<void> => {
    if (sending.current || !online) return;
    sending.current = true;
    setBusy(true);
    setBlocked(false);
    try {
      const step = await prepare();
      useSignStore.getState().begin({ step, complete: { kind: "deleteAccount" } });
      router.push("/sign");
    } catch (error) {
      // 진행 중 심부름이 있어 거절되면 한 줄 안내 (DR-45), 그 밖의 실패는 화면 그대로
      if (error instanceof Error && (error as { code?: unknown }).code === "ACCOUNT_HAS_RUNNING_ERRAND") setBlocked(true);
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  return (
    <View style={styles.screen}>
      <TopBar title={copy.title} backLabel={copy.back} onBack={close} />
      <ScrollView contentContainerStyle={styles.content}>
        <ListGroup>
          <StackedRow label={copy.erasedLabel} value={copy.erasedValue} />
          <StackedRow label={copy.keptLabel} value={copy.keptValue} />
        </ListGroup>
        <Text style={styles.wallet}>{copy.wallet}</Text>
        {blocked ? (
          <Text accessibilityRole="alert" style={styles.blocked}>
            {copy.runningErrand}
          </Text>
        ) : null}
      </ScrollView>
      <View style={styles.footer}>
        <BlockButton kind="danger" size="md" label={copy.confirm} busy={busy} disabled={!online} onPress={() => void run()} />
        <TextButton tone="muted" label={copy.keep} disabled={busy} onPress={close} />
      </View>
    </View>
  );
}

// DR-34: 임시. 화면 틀과 제목, 설명 부품이 packages/ui에 생기면 이 스타일은 없어진다 (시안 보드 DeleteAccount 값 그대로).
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg },
  content: { flexGrow: 1, paddingTop: 8, paddingHorizontal: 20, gap: 14 },
  // 시안 DeleteAccount: 글 padding 0 4px, 15/22
  wallet: { paddingHorizontal: 4, fontFamily, fontSize: fontSize.body, lineHeight: 22, color: color.ink },
  // DR-45: 글만 정해졌고 자리는 보드에 없다. 안내 글 바로 아래, 같은 글 크기에 danger 색 (디자인 요청)
  blocked: { paddingHorizontal: 4, fontFamily, fontSize: fontSize.body, lineHeight: 22, color: color.danger },
  // 시안 DeleteAccount: padding 12px 20px 40px, gap 4 (화면 아래에 붙는다)
  footer: { paddingTop: 12, paddingHorizontal: 20, paddingBottom: 40, gap: 4 },
});
