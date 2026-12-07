import { BlockButton, KvRow, Panel, Sheet, TextButton, YongiChip, color, fontFamilyFor } from "@yongi/ui";
import { useRouter } from "expo-router";
import { useRef } from "react";
import { StyleSheet, Text, View } from "react-native";
import { serviceDisconnect as copy } from "../../../copy/Services";
import { useMe } from "../../me/hooks/use-me";
import { useOnline } from "../../net/use-online";
import { useBackAction } from "../../onboarding/hooks/use-back-action";
import { useDisconnect, useServiceList } from "../hooks/use-service-list";

/**
 * 연결 끊기 시트 (service-disconnect.md): 목록 캐시의 그 행(`disconnect`, `connectionId`)으로 무엇이 지워지고 멈추고 남는지 보이고 확인받는다.
 * 끊기는 확인 창을 더 띄우지 않고 한 번 (진행 중 끌어 닫기, 뒤로 막음). 실패하면 시트 그대로 busy만 푼다. 끊김(오프라인)이면 끊기 비활성.
 * 진동 없음 (돈, 전화, 서명이 아님).
 */
export function ServiceDisconnectSheetContainer({ id }: { id: string }) {
  const router = useRouter();
  const me = useMe();
  const online = useOnline();
  const list = useServiceList();
  const disconnect = useDisconnect();
  const sending = useRef(false);
  const found = list.data?.services.find((service) => service.id === id);
  // 끊은 뒤 목록이 다시 읽혀 행이 바뀌어도 닫힐 때까지 시트 내용은 그대로 둔다 (빈 화면이 깜빡이지 않게)
  const lastRow = useRef(found);
  if (found?.disconnect !== undefined) lastRow.current = found;
  const row = found?.disconnect !== undefined ? found : lastRow.current;
  const species = me.data?.user.species;

  const closeRef = useRef<() => void>(() => undefined);
  const { release } = useBackAction(() => closeRef.current());
  const close = (): void => {
    if (sending.current) return;
    release();
    router.back();
  };
  closeRef.current = close;

  const submit = async (): Promise<void> => {
    if (sending.current || row?.connectionId === undefined) return;
    sending.current = true;
    try {
      await disconnect.mutateAsync(row.connectionId);
      sending.current = false;
      close();
      sending.current = true; // 끊은 뒤 닫힐 때까지 다시 누르지 못한다
    } catch {
      sending.current = false; // 실패: 시트 그대로
    }
  };

  if (!species || !row?.disconnect) return null;
  return (
    <Sheet onClose={close}>
      <View style={styles.body}>
        <YongiChip species={species} text={copy.chip} />
        <Text accessibilityRole="header" style={styles.title}>
          {row.disconnect.title}
        </Text>
        <Panel tone="surface">
          {row.disconnect.lines.map((line, index) => (
            <KvRow key={String(index)} label={line.label} value={line.value} {...(line.tone !== undefined ? { tone: line.tone } : {})} />
          ))}
        </Panel>
        <BlockButton kind="danger" size="sheet" label={copy.confirm} busy={disconnect.isPending} disabled={!online} onPress={() => void submit()} />
        <TextButton tone="muted" label={copy.keep} disabled={disconnect.isPending} onPress={close} />
      </View>
    </Sheet>
  );
}

// DR-34: 임시. 화면 틀과 제목, 설명 부품이 packages/ui에 생기면 이 스타일은 없어진다 (시안 보드 값 그대로).
const styles = StyleSheet.create({
  // 옆 20, 위 10, 아래 34는 Sheet 부품이 준다 (시안 ServiceDisconnect padding 10px 20px 34px). 따로 주면 옆이 40이 된다
  body: { gap: 14 },
  title: { fontFamily: fontFamilyFor("700"), fontSize: 22, lineHeight: 30, color: color.ink },
});
