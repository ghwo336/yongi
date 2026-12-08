import { useQueryClient } from "@tanstack/react-query";
import { BlockButton, FactNote, KvRow, Panel, Sheet, SheetFail, SheetLoading, TextButton, YongiChip, color, fontFamily, fontFamilyFor, fontSize, lineHeight } from "@yongi/ui";
import type { ConfirmCard } from "@yongi/shared";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { cancel as copy } from "../../../copy/Cancel";
import { common } from "../../../copy/common";
import { useServices } from "../../../lib/services";
import { LOADING_AFTER_MS, useAfterDelay } from "../../layout/ReadState";
import { useOnline } from "../../net/use-online";
import { useMe } from "../../me/hooks/use-me";
import { useBackAction } from "../../onboarding/hooks/use-back-action";
import { useCancel, useCancelPrepare } from "../hooks/use-errand-actions";
import { errandKey } from "../hooks/use-errands";

/**
 * 예약 취소 시트 (cancel.md): 열 때 서버에서 취소 카드(돌려받는 돈, 받는 곳)를 받고, 받기 전에는 "취소하기"가 비활성이다.
 * 카드를 기다리는 동안은 점, 못 받으면 "못 불러왔어요"와 "다시 시도"(MoreStates 보드, 시트 안 모양)이고 취소하기는 비활성 그대로. 다시 시도는 사람이 누를 때만. 취소하기는 서버가 준 확인 토큰을 그대로 돌려보내고,
 * 실패하면 busy만 풀고 자동으로 다시 하지 않는다. 성공하면 상세를 다시 읽고 시트를 닫는다. 끊김이면 prepare도 부르지 않는다.
 */
export function CancelSheetContainer({ id }: { id: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const me = useMe();
  const online = useOnline();
  const prepare = useCancelPrepare();
  const cancel = useCancel();
  const [card, setCard] = useState<ConfirmCard | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const failedAttempt = useRef(-1);
  const sending = useRef(false);
  const { haptics } = useServices();
  const species = me.data?.user.species;

  useEffect(() => {
    if (!online || card !== undefined || failedAttempt.current === attempt) return; // 실패한 시도는 다시 이어져도 자동으로 다시 하지 않는다
    const abort = new AbortController();
    setFailed(false);
    prepare(id, abort.signal).then(setCard, () => {
      if (!abort.signal.aborted) {
        failedAttempt.current = attempt;
        setFailed(true);
      } // 실패하면 "다시 시도" (자동으로 다시 하지 않는다)
    });
    return () => abort.abort();
    // 열 때 한 번, 끊긴 채 열었으면 다시 이어졌을 때 한 번 (읽기뿐인 첫 요청이다). 실패 뒤는 사람이 "다시 시도"를 누를 때만 (attempt)
  }, [id, attempt, online]);
  const slow = useAfterDelay(card === undefined && !failed && online, LOADING_AFTER_MS);

  const closeRef = useRef<() => void>(() => undefined);
  const { release } = useBackAction(() => closeRef.current());
  const close = (): void => {
    if (sending.current) return;
    release(); // 스스로 닫을 때는 먼저 막기를 푼다
    router.back();
  };
  closeRef.current = close;

  const submit = async (): Promise<void> => {
    if (!card?.consentToken || sending.current) return;
    sending.current = true; // 두 번 눌러도 한 번 (state는 다음 그림까지 늦다)
    setBusy(true);
    haptics.impactLight();
    try {
      await cancel({ errandId: id, consentToken: card.consentToken });
      void queryClient.invalidateQueries({ queryKey: errandKey(id) });
      // 성공: 이 토큰은 썼다. 닫힐 때까지 다시 누르지 못하게 sending은 그대로 둔다
      sending.current = false;
      close();
      sending.current = true;
    } catch {
      // 만료, 실패: 시트 그대로 busy만 푼다. 다시 열면 새 카드
      sending.current = false;
      setBusy(false);
    }
  };

  if (!species) return null;
  // 환불 기한이 지난 취소 (CancelLate 보드, DR-41): 용이 칩과 환불 방패 글 없이 제목, 설명, 못 돌려받는 돈 줄, "그래도 취소", "그대로 둘래".
  // 글과 금액은 서버 카드 그대로고, 같은 취소 길(확인 토큰)로 간다. 그냥 취소가 아니라 "환불 없음" 토큰이 필요하다 (서버가 모양을 묶는다)
  if (card?.noRefund === true) {
    return (
      <Sheet onClose={close}>
        <View style={styles.lateHead}>
          {card.title ? (
            <Text accessibilityRole="header" style={styles.title}>
              {card.title}
            </Text>
          ) : null}
          <Text style={styles.lateBody}>{card.say}</Text>
        </View>
        <Panel tone="surface">
          <View style={styles.rows}>
            {card.lines.map((line, index) => (
              <KvRow key={String(index)} label={line.label} value={line.value} tone="strong" />
            ))}
          </View>
        </Panel>
        <View style={styles.lateButtons}>
          <BlockButton kind="primary" size="md" label={card.primary?.label ?? ""} busy={busy} disabled={!online} onPress={() => void submit()} />
          <TextButton tone="muted" label={card.secondary?.label ?? ""} disabled={busy} onPress={close} />
        </View>
      </Sheet>
    );
  }
  return (
    <Sheet onClose={close}>
      {/* 시안 Cancel: 칩과 제목 gap 10, 시트 안 간격 18은 Sheet가 쥔다, 버튼 둘 gap 4 */}
      <View style={styles.head}>
        {card ? <YongiChip species={species} text={card.say} /> : null}
        {card?.title ? (
          <Text accessibilityRole="header" style={styles.title}>
            {card.title}
          </Text>
        ) : null}
      </View>
      {card === undefined && failed ? <SheetFail label={common.sheetFailed} retryLabel={common.retry} disabled={!online} onRetry={() => setAttempt((n) => n + 1)} /> : null}
      {card === undefined && !failed && slow ? <SheetLoading label={common.sheetLoading} /> : null}
      {card ? (
        <Panel tone="surface">
          <View style={styles.rows}>
            {card.lines.map((line, index) => (
              <KvRow key={String(index)} label={line.label} value={line.value} {...(line.tone !== undefined ? { tone: line.tone } : {})} />
            ))}
          </View>
        </Panel>
      ) : null}
      <FactNote icon="shield" tone="muted" size={13} text={copy.note} />
      <View style={styles.buttons}>
        <BlockButton kind="danger" size="sheet" label={card?.primary?.label ?? copy.primary} busy={busy} disabled={!card || !online} onPress={() => void submit()} />
        <TextButton tone="muted" label={card?.secondary?.label ?? copy.secondary} disabled={busy} onPress={close} />
      </View>
    </Sheet>
  );
}

// DR-34: 임시. 화면 틀과 제목, 설명 부품이 packages/ui에 생기면 이 스타일은 없어진다 (시안 보드 Cancel 값 그대로).
const styles = StyleSheet.create({
  head: { gap: 10 },
  rows: { gap: 10 },
  buttons: { gap: 4 },
  title: { fontFamily: fontFamilyFor("700"), fontSize: 22, lineHeight: 30, color: color.ink },
  /** 시안 CancelLate: 제목과 설명 사이 6, 설명 15 / 23, 버튼 둘 사이 6 */
  lateHead: { gap: 6 },
  lateBody: { fontFamily, fontSize: fontSize.body, lineHeight: lineHeight.relaxed, color: color.muted },
  lateButtons: { gap: 6 },
});
