import { BlockButton, FactNote, KvRow, ListGroup, Sheet, TextButton, YongiChip, color, fontFamily, fontFamilyFor, fontSize } from "@yongi/ui";
import { ServiceId, WINDOW_SEC, formatWindowLabel } from "@yongi/shared";
import { useRouter } from "expo-router";
import { useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { grant as copy } from "../../../copy/Grant";
import { fill } from "../../../lib/fill";
import { useServices } from "../../../lib/services";
import { SheetReadState } from "../../layout/SheetReadState";
import { useMe } from "../../me/hooks/use-me";
import { useOnline } from "../../net/use-online";
import { useBackAction } from "../../onboarding/hooks/use-back-action";
import { useSignStore } from "../../sign/sign-store";
import { usePerm, usePerms, usePermsPrepare } from "../hooks/use-perms";

/**
 * 쓸 돈 정하기 시트 (grant.md): 처음 쓰는 서비스의 한 번에, 합쳐서, 끝나는 날을 보이고 파우치로 승인한다.
 * 글을 받기 전과 못 받았을 때는 시트 안 모양(MoreStates 보드)이다. 값은 서버가 쓴 글(`ServicePerm.text`) 그대로. 승인은 prepare 뒤 서명 지시를 서명 스토어에 넣고 sign 화면으로 간다 (판정 뒤 sign 화면이 이 시트도 닫는다).
 * "안 할래요"(MoreStates 보드의 서명 취소 줄)는 시트만 닫는다 (서버 호출 없음). 승인이 진행 중이면 끌어 닫기, 뒤로를 막고, 끊김이면 승인만 비활성.
 * 줄 "바꾸기"(GrantEdit 단계)는 시안 부품이 없어 만들지 않았다 (보고).
 */
export function GrantContainer({ serviceId }: { serviceId: string }) {
  const router = useRouter();
  const { haptics } = useServices();
  const me = useMe();
  const online = useOnline();
  const parsed = ServiceId.safeParse(serviceId);
  const id = parsed.success ? parsed.data : undefined;
  const query = usePerm(id);
  const prepare = usePermsPrepare();
  const global = usePerms().data?.global;
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const user = me.data?.user;

  const closeRef = useRef<() => void>(() => undefined);
  const { release } = useBackAction(() => closeRef.current());
  const close = (): void => {
    if (sending.current) return;
    release(); // 스스로 닫을 때는 먼저 막기를 푼다 (안 그러면 자기 뒤로가 다시 막힌다)
    router.back();
  };
  closeRef.current = close;

  const approve = async (): Promise<void> => {
    const shown = query.data;
    if (sending.current || id === undefined || shown === undefined) return;
    sending.current = true;
    setBusy(true);
    haptics.impactLight();
    try {
      // 시트에 보인 값 그대로 승인한다. 값 없이 켜기만 보내면 아직 정하지 않은 서비스는 서버가 "grant"(이 시트를 보여라)로 답해 아무 일도 없었다 (2026-12-07 실기기)
      // 한 번에는 시트에 보인 값(전체 한 번에 쓸 돈보다 크면 그 값으로 줄인 글)과 같게 보낸다: 서버는 서비스 한 번에가 전체 한도를 넘으면 거절하는데, 보이는 글은 이미 줄어 있어 눌러도 아무 일이 없었다
      const perTxCap = clampPerTx(shown.perTxCap, global?.perTxLimit);
      const result = await prepare(id, { enabled: true, perTxCap, periodLimit: shown.periodLimit, windowSec: shown.windowSec, expiresAtMs: shown.expiresAtMs });
      if (result.next === "sign") {
        useSignStore.getState().begin({ step: result.step, complete: { kind: "perms", serviceId: id } });
        router.push("/sign");
      }
    } catch {
      // 서버가 거절했거나 응답을 못 받았다: 시트 그대로 busy만 푼다 (자동 재시도 없음)
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  const perm = query.data;
  if (id === undefined || !user?.yongiNameForms || !user.species) return null;
  return (
    <Sheet onClose={close}>
      <View accessibilityLabel={copy.sheetLabel} style={styles.body}>
        <View style={styles.head}>
          <YongiChip species={user.species} text={fill(copy.chipTemplate, { subject: user.yongiNameForms.subject })} />
          {perm ? (
            <>
              <Text accessibilityRole="header" style={styles.title}>
                {fill(copy.titleTemplate, { service: perm.name })}
              </Text>
              <Text style={styles.desc}>{copy.desc}</Text>
            </>
          ) : null}
        </View>
        <SheetReadState query={query} hasData={perm !== undefined}>
          {perm ? (
            <>
              <ListGroup>
                <KvRow size="lg" label={copy.perTxLabel} value={perm.text.perTx} />
                <KvRow size="lg" label={copy.limitLabel} value={limitWithPeriod(perm.windowSec, perm.text.limit)} />
                <KvRow size="lg" label={copy.untilLabel} value={perm.text.until} />
              </ListGroup>
              <FactNote icon="shield" tone="muted" size={13} text={copy.note} />
              <View style={styles.buttons}>
                <BlockButton size="sheet" label={copy.approve} busy={busy} disabled={!online} onPress={() => void approve()} />
                <TextButton tone="muted" label={copy.later} disabled={busy} onPress={close} />
              </View>
            </>
          ) : null}
        </SheetReadState>
      </View>
    </Sheet>
  );
}

/** 서비스 한 번에 한도가 전체 한 번에 한도(0이면 없음)보다 크면 전체 한도로. 올리는 일은 없다 */
function clampPerTx(perTxCap: string, globalPerTx: string | undefined): string {
  if (globalPerTx === undefined) return perTxCap;
  const global = BigInt(globalPerTx);
  return global > 0n && BigInt(perTxCap) > global ? globalPerTx : perTxCap;
}

/** 시안 Grant 합쳐서 줄: "7일에 150,000원까지". 기간 말은 체인 값(windowSec)에서, 돈 글은 서버 글 그대로. 날 단위로 떨어지지 않으면 기간 말 없이 서버 글만 */
function limitWithPeriod(windowSec: number, limitText: string): string {
  if (windowSec <= 0 || windowSec % WINDOW_SEC.day !== 0) return limitText;
  return fill(copy.limitTemplate, { period: formatWindowLabel(windowSec), limit: limitText });
}

// DR-34: 임시. 화면 틀과 제목, 설명 부품이 packages/ui에 생기면 이 스타일은 없어진다 (시안 보드 Grant 값 그대로).
const styles = StyleSheet.create({
  /** 시안 Grant: 시트 안(옆 20, 간격 18)은 Sheet가 정한다. 여기서 또 띄우지 않는다 (예전엔 옆이 40이 됐다) */
  body: { gap: 18 },
  /** 시안 Grant: 칩, 제목, 설명 묶음 gap 10 */
  head: { gap: 10 },
  /** 시안 Grant: 승인과 다음에 gap 4 */
  buttons: { gap: 4 },
  title: { fontFamily: fontFamilyFor("700"), fontSize: fontSize.title3, lineHeight: 30, letterSpacing: -0.3, color: color.ink },
  desc: { fontFamily, fontSize: fontSize.sub, lineHeight: 21, color: color.muted },
});
