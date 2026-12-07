import { KvRow, Divider, Panel, SignWait, TextButton } from "@yongi/ui";
import { PouchiError } from "@yongi/pouchi-native";
import type { SignResult } from "@yongi/shared";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { pouchiSign } from "../../../copy/PouchiSign";
import { useServices } from "../../../lib/services";
import { useChatDispatch } from "../../chat/hooks/use-chat-state";
import { useConfirmComplete } from "../../errands/hooks/use-errand-actions";
import { useMe } from "../../me/hooks/use-me";
import { useBackAction } from "../../onboarding/hooks/use-back-action";
import { OnboardingFrame } from "../../onboarding/layout/OnboardingFrame";
import { useOnline } from "../../net/use-online";
import { useDeleteAccount, usePauseComplete, usePermsComplete } from "../hooks";
import { markWindowOpened } from "../sign-record";
import { useSignStore } from "../sign-store";
import type { SignCurrent } from "../sign-store";

/**
 * 파우치 서명 기다림 (pouchi-sign.md, pouchi-sign-pay.md): 전체 화면 모달, 뜨자마자 파우치 창을 연다. 요약 줄은 서버가 준 `summary` 그대로.
 * 창에서 돌아오면 결과를 서버에 보내고 스스로 닫힌다. 성공을 이 화면에 그리지 않는다 (판정은 서버, 대화의 진행 카드와 다녀옴 말풍선).
 * - approved, unknown(결과 모름): complete를 부른다 (unknown은 서버가 찾는다). 응답이 또 `next: sign`이면 같은 화면에서 요약을 바꿔 다음 창을 연다.
 * - cancelled, rejected, 안드로이드 뒤로(iOS 쓸어 닫기는 DR-52 대기): 서명 취소. 대화 카드에서 왔으면 그 카드에 한 줄, 그 밖은 그대로 닫는다.
 * - 파우치가 바쁨(BUSY), 서명 만료: 글 없이 닫는다 (사용자가 취소한 것이 아니다).
 * 자동 재시도는 없다 (CLAUDE.md 9): complete가 네트워크 오류를 두 번 받으면 결과를 쥐고 있다가 "파우치 다시 열기"를 누르면 같은 키로 complete만 다시 묻는다 (창을 새로 열지 않는다).
 */
export function SignContainer() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { pouchi, haptics } = useServices();
  const me = useMe();
  const online = useOnline();
  const dispatch = useChatDispatch();
  const current = useSignStore((store) => store.current);
  const confirmComplete = useConfirmComplete();
  const permsComplete = usePermsComplete();
  const pauseComplete = usePauseComplete();
  const deleteAccount = useDeleteAccount();
  const [busy, setBusy] = useState(false);
  const windowOpen = useRef(false);
  const completing = useRef(false);
  const pendingResult = useRef<SignResult | undefined>(undefined);
  const gone = useRef(false);
  /** 파우치 창이 떠 있는 동안 뒤로를 눌러 나갔다: 결과를 모르니 취소 줄도, 취소 표시도 쓰지 않는다 (창이 취소, 거절로 끝나면 그때 쓴다) */
  const leftDuringWindow = useRef(false);
  /** 결과를 쥔 까닭이 응답을 못 받은 네트워크 오류인가 (이어지면 같은 키로 한 번 다시 묻는다) */
  const heldByNetwork = useRef(false);
  const backHandler = useRef<() => void>(() => undefined);
  // 뒤로, 쓸기는 이 화면이 직접 받는다. 스스로 떠날 때는 release()를 먼저 부른다 (안 그러면 자기 뒤로가 다시 막힌다)
  const { release } = useBackAction(() => backHandler.current());

  const errandOf = (c: SignCurrent): string | undefined => (c.complete.kind === "errand" ? c.complete.errandId : c.complete.kind === "pause" ? c.complete.errandId : undefined);

  const close = useCallback(
    (c: SignCurrent, how: "done" | "cancelled" | "aborted" | "held"): void => {
      gone.current = true;
      const errandId = errandOf(c);
      if (errandId !== undefined) {
        // held: 승인 결과를 서버가 아직 판정하지 않았다. 취소한 것이 아니므로 한 줄 없이 눌린 카드 그대로 두고 서버 판정(진행 카드, 다녀옴)을 기다린다
        if (how === "done" || how === "held") dispatch({ type: "signDone", errandId });
        else if (how === "cancelled") dispatch({ type: "signCancelled", errandId });
        else dispatch({ type: "signAborted", errandId });
      }
      useSignStore.getState().clear();
      // 내 권한 탭은 서명을 마쳤든 취소했든 서버 값으로 다시 읽는다 (멈춤은 서명 전에 서버에서 이미 걸렸을 수 있다)
      if (c.complete.kind === "perms" || c.complete.kind === "pause") void queryClient.invalidateQueries({ queryKey: ["perms"] });
      release();
      if (how === "done" && c.complete.kind === "deleteAccount") router.replace("/start"); // 계정이 지워졌다: 쌓인 화면을 모두 버리고 Start로
      else if (how === "done" && c.complete.kind === "perms") router.dismissAll(); // 쓸 돈 시트도 닫고 대화로
      else router.back();
    },
    [dispatch, router, release, queryClient],
  );

  const complete = useCallback(
    async (c: SignCurrent, result: SignResult): Promise<void> => {
      completing.current = true;
      if (!gone.current) setBusy(true); // 화면이 이미 닫혔으면 상태를 바꾸지 않는다
      try {
        if (c.complete.kind === "errand") {
          const response = await confirmComplete({ errandId: c.complete.errandId, result, ...(c.step.sign.mode === "request" ? { requestId: c.step.sign.requestId } : {}) });
          if (gone.current) return; // 뒤로 나가며 보낸 마지막 물음: 이 화면은 이미 닫혔다
          if ("next" in response) {
            // 서명이 둘인 일(한도 올리고 결제): 같은 화면에서 요약만 바꿔 다음 창을 연다
            pendingResult.current = undefined;
            heldByNetwork.current = false;
            useSignStore.getState().replaceStep(response.step);
            return;
          }
        } else if (c.complete.kind === "perms") {
          const { perm } = await permsComplete(c.complete.serviceId, result);
          // 체인 스위치가 바뀐 것이 판정됐다 (내 권한 스위치): 선택 진동. 서명 취소나 값이 그대로면 진동 없음 (feedback.md)
          if (c.complete.enabledBefore !== undefined && perm.enabled !== c.complete.enabledBefore) haptics.selection();
        }
        else if (c.complete.kind === "deleteAccount") await deleteAccount(result);
        else await pauseComplete(result);
        pendingResult.current = undefined;
        heldByNetwork.current = false;
        if (!gone.current) close(c, "done");
      } catch (error) {
        // 서버가 오류로 답했거나 응답을 두 번 못 받았다: 결과를 쥐고 화면에 남는다. 사람이 다시 눌러야 한다
        // (응답을 못 받은 네트워크 오류는 이어질 때 같은 키로 한 번 다시 묻는다)
        pendingResult.current = result;
        heldByNetwork.current = error instanceof Error && error.name === "ApiNetworkError";
      } finally {
        completing.current = false;
        if (!gone.current) setBusy(false);
      }
    },
    [confirmComplete, permsComplete, pauseComplete, deleteAccount, close, haptics],
  );

  const openWindow = useCallback(
    async (c: SignCurrent): Promise<void> => {
      if (windowOpen.current || completing.current) return;
      const { sign } = c.step;
      // 호출 묶음 서명(길 NB)은 pouchi-native에 아직 API가 없다. 서명 창을 열 수 없어 글 없이 닫는다
      if (sign.mode !== "request" || Date.now() >= sign.expiresAtMs) return close(c, "aborted");
      windowOpen.current = true;
      // 서명 창을 연 심부름 기록 (끊김 카드가 "돈은 아직 안 나갔어요"를 가르는 근거). 창을 열기 전에 남긴다
      // 남기지 못하면(저장 실패, 시간 초과) 창을 열지 않는다: 다시 켠 뒤 "돈은 아직 안 나갔어요"라고 잘못 말하지 않게 (글 없이 닫는다)
      if (c.complete.kind === "errand") {
        const saved = await markWindowOpened(c.complete.errandId);
        if (gone.current) {
          // 기록을 남기는 동안 뒤로를 눌러 이미 닫혔다: 창을 열지 않는다
          windowOpen.current = false;
          return;
        }
        if (!saved) {
          windowOpen.current = false;
          return close(c, "aborted");
        }
      }
      let result: SignResult = {};
      try {
        const outcome = await pouchi.openSignRequest({ requestId: sign.requestId, title: sign.title });
        if (gone.current) {
          // 창이 떠 있는 동안 뒤로를 눌러 나갔다 (그때는 카드의 눌림 상태를 그대로 뒀다, held 길과 같다).
          // 승인, 결과 모름: 조용히 버리지 않고 같은 키로 complete를 한 번 보내 서버가 판정하게 한다. 계정 지우기는 사용자가 취소했으니 보내지 않는다.
          // 취소, 거절: 이제야 서명 취소다 (그 카드에 한 줄). 결과가 끝내 안 오면 카드는 눌린 채로 서버 sign_watch가 판정한다.
          if (outcome.status === "approved" || outcome.status === "unknown") {
            if (c.complete.kind !== "deleteAccount") void complete(c, outcome.resultHandle ? { resultHandle: outcome.resultHandle } : {});
          } else if (leftDuringWindow.current) {
            const errandId = errandOf(c);
            if (errandId !== undefined) dispatch({ type: "signCancelled", errandId });
          }
          return;
        }
        if (outcome.status === "cancelled" || outcome.status === "rejected") return close(c, "cancelled");
        result = outcome.resultHandle ? { resultHandle: outcome.resultHandle } : {};
      } catch (error) {
        if (gone.current) return;
        if (error instanceof PouchiError && error.code === "BUSY") return close(c, "aborted");
        // 결과를 모르는 실패: 서버에 물어 찾는다 (돈이 안 나갔다고 잘못 말하지 않는다)
      } finally {
        windowOpen.current = false;
      }
      await complete(c, result);
    },
    [pouchi, close, complete, dispatch],
  );

  // 처음 뜰 때, 그리고 서명이 둘일 때 다음 step이 오면 창을 연다
  const stepId = current?.step.sign.mode === "request" ? current.step.sign.requestId : current ? "calls" : undefined;
  useEffect(() => {
    if (current === undefined) return;
    leftDuringWindow.current = false;
    gone.current = false; // 새 서명 (같은 화면에서 이어지는 다음 서명도 포함)
    // 서명이 둘이면 앞 complete가 끝나 busy가 풀린 뒤에 연다
    void Promise.resolve().then(() => openWindow(current));
    // current는 stepId가 바뀔 때만 다시 본다
  }, [stepId]);

  // 파우치 창이 떠 있지 않은 채로 서명이 만료되면 글 없이 닫는다 (pouchi-sign.md "서명 만료", 다시 열지 않는다)
  const expiresAtMs = current?.step.sign.expiresAtMs;
  useEffect(() => {
    if (current === undefined || expiresAtMs === undefined) return;
    const timer = setTimeout(() => {
      if (!windowOpen.current && !completing.current && !gone.current) close(current, "aborted");
    }, Math.max(0, expiresAtMs - Date.now()));
    return () => clearTimeout(timer);
  }, [expiresAtMs]);

  // 서명 정보가 없으면(앱이 다시 켜짐 등) 화면을 바로 닫는다
  useEffect(() => {
    if (current === undefined && !gone.current) {
      release();
      router.back();
    }
  }, [current, router, release]);

  // 뒤로, 쓸기: 결과를 보내는 중에는 막는다.
  // - 쥔 승인 결과(approved, unknown)가 있으면 서명 취소가 아니다: 취소 줄 없이 닫고, 닿을 수 있으면 같은 키로 complete를 한 번 더 묻는다.
  //   판정은 서버가 하고 대화의 진행 카드, 다녀옴 말풍선이 바꾼다 (money-moments.md, payment-flow.md "승인은 확인하는 중").
  // - 그 밖에는 서명 취소 (창이 떠 있어도 같다)
  backHandler.current = () => {
    if (!current || completing.current) return;
    const held = pendingResult.current;
    if (held !== undefined) {
      const resend = online && heldByNetwork.current; // 응답을 못 받은 때만 같은 키로 한 번 더 묻는다 (서버가 오류로 답했으면 다시 보내지 않는다)
      if (current.complete.kind === "deleteAccount") {
        // 계정 지우기: 결과를 알기 전에는 나가지 않는다. 지워졌으면 complete가 Start로 보내고, 아니면 지우기 화면으로 돌아간다
        void (async () => {
          if (resend) await complete(current, held);
          if (!gone.current) close(current, "aborted");
        })();
        return;
      }
      if (resend) void complete(current, held);
      close(current, "held");
      return;
    }
    // 파우치 창이 떠 있으면 결과를 아직 모른다: 취소 줄 없이 닫고 카드의 눌림 상태는 그대로 둔다 (held 길과 같다)
    if (windowOpen.current) {
      leftDuringWindow.current = true;
      close(current, "held");
      return;
    }
    close(current, "cancelled");
  };

  // 끊겼다가 이어지면, 응답을 못 받은 채 쥔 결과를 같은 키로 한 번 다시 묻는다 (pouchi-sign.md "끊김", CLAUDE.md 9의 예외)
  useEffect(() => {
    if (!online || current === undefined || gone.current || completing.current) return;
    if (pendingResult.current !== undefined && heldByNetwork.current) {
      heldByNetwork.current = false;
      void complete(current, pendingResult.current);
    }
  }, [online]);

  const reopen = (): void => {
    if (!current || windowOpen.current || completing.current) return;
    if (pendingResult.current !== undefined) void complete(current, pendingResult.current);
    else void openWindow(current);
  };

  const species = me.data?.user.species;
  if (!current || !species) return null;
  return (
    <OnboardingFrame
      centered
      gap={0}
      side={24}
      bottom={<TextButton tone="muted" label={pouchiSign.reopen} onPress={reopen} disabled={!online || busy} />}
    >
      <View style={styles.wait}>
        <SignWait species={species} title={pouchiSign.title} gap={22}>
          <View style={styles.summary}>
            <Panel tone="surface">
              <View style={styles.lines}>
                {current.step.summary.map((line, index) => (
                  <FragmentLine key={String(index)} line={line} />
                ))}
              </View>
            </Panel>
          </View>
        </SignWait>
      </View>
    </OnboardingFrame>
  );
}

function FragmentLine({ line }: { line: { label: string; value: string; tone?: "default" | "strong" | "danger" | "accent" | undefined; divider?: boolean | undefined } }) {
  return (
    <>
      {line.divider === true ? <Divider /> : null}
      <KvRow label={line.label} value={line.value} {...(line.tone !== undefined ? { tone: line.tone } : {})} />
    </>
  );
}

// 보드(PouchiSign, PouchiSignPay): 요약 판은 옆 끝까지(align-self stretch), 줄 사이 8. SignWait 안은 가운데 맞춤이라 감싸서 늘린다.
const styles = StyleSheet.create({
  wait: { alignSelf: "stretch" },
  summary: { alignSelf: "stretch" },
  lines: { gap: 8 },
});
