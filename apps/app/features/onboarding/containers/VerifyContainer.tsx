import { BlockButton, IconPointList, TextButton, TopBar, YongiChip } from "@yongi/ui";
import { useRouter } from "expo-router";
import { useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { common } from "../../../copy/common";
import { verify } from "../../../copy/Verify";
import { useServices } from "../../../lib/services";
import { useUpdateMe } from "../../me/hooks/use-me";
import { useOnline } from "../../net/use-online";
import { useBackAction } from "../hooks/use-back-action";
import { useGoNext } from "../hooks/use-go-next";
import { useIdentityComplete, useIdentityStart } from "../hooks/use-identity";
import { useLogout } from "../hooks/use-session";
import { OnboardingFrame } from "../layout/OnboardingFrame";
import { ScreenDesc, ScreenTitle } from "../layout/ScreenText";

type Busy = "verify" | "defer" | "logout" | null;

/**
 * Verify: 본인 인증 (verify.md, 가입 흐름의 `(auth)/verify`). 서버를 부르는 세 버튼은 누르면 busy,
 * 그동안 나머지는 비활성. 뒤로(TopBar, 안드로이드 뒤로)는 로그아웃 후 Start (Q-26 열림, Claude 제안).
 * 인증 창을 여는 방식은 Q-11이라 창을 못 열면(실패, 취소) 화면 그대로 둔다.
 * `stacked`(쌓이는 `verify-identity`, 막힘 카드와 나 탭): 뒤로 = `router.back()`(로그아웃 아님, 진행 중이어도 갈 수 있다),
 * "나중에" 없음, 인증이 끝나면 `router.back()` (verify.md 메모, navigation.md "파우치 다녀오기").
 */
export function VerifyContainer({ stacked = false }: { stacked?: boolean } = {}) {
  const router = useRouter();
  const { identity } = useServices();
  const identityStart = useIdentityStart();
  const identityComplete = useIdentityComplete();
  const updateMe = useUpdateMe();
  const logout = useLogout();
  const goNext = useGoNext();
  const online = useOnline();
  const [busy, setBusy] = useState<Busy>(null);
  // 쌓이는 화면에서 뒤로 나갔다: 그 뒤에 늦게 온 응답으로 인증 창을 열거나 router.back()을 다시 부르지 않는다
  const left = useRef(false);
  // 안드로이드 뒤로, iOS 쓸기, 머리의 뒤로 모두 로그아웃 후 Start (navigation.md). back은 아래에서 정의된다
  const backRef = useRef<() => Promise<void>>(async () => undefined);
  const { release } = useBackAction(() => void backRef.current(), !stacked);

  const run = async (kind: Exclude<Busy, null>, work: () => Promise<void>): Promise<void> => {
    if (busy !== null) return;
    setBusy(kind);
    try {
      await work();
    } catch {
      // 인증 실패, 취소: 화면 그대로
    } finally {
      setBusy(null);
    }
  };

  const verifyNow = () =>
    run("verify", async () => {
      const { url } = await identityStart.mutateAsync();
      if (left.current) return;
      const result = await identity.open(url);
      if (result === null) return;
      await identityComplete.mutateAsync(result);
      if (stacked) {
        if (!left.current) {
          left.current = true;
          router.back();
        }
        return;
      }
      await goNext({ beforeLeave: release });
    });
  const defer = () =>
    run("defer", async () => {
      await updateMe.mutateAsync({ verifyDeferred: true });
      await goNext({ beforeLeave: release });
    });
  const back = (): Promise<void> | void => {
    if (stacked) {
      if (left.current) return;
      left.current = true;
      return router.back();
    }
    return run("logout", async () => {
      await logout.mutateAsync();
      release();
      router.replace("/start");
    });
  };

  backRef.current = async () => back();

  return (
    <OnboardingFrame
      gap={24}
      head={<TopBar backLabel={common.back} onBack={() => void back()} />}
      bottom={
        <>
          <BlockButton size="md" label={verify.cta} busy={busy === "verify"} disabled={!online || (busy !== null && busy !== "verify")} onPress={() => void verifyNow()} />
          {stacked ? null : <TextButton tone="muted" label={common.later} busy={busy === "defer"} disabled={!online || (busy !== null && busy !== "defer")} onPress={() => void defer()} />}
        </>
      }
    >
      <View style={styles.intro}>
        <YongiChip species="flower" text={verify.chip} />
        <ScreenTitle text={verify.title} />
        <ScreenDesc text={verify.desc} />
      </View>
      <IconPointList marker="icon" panel divided items={verify.points.map((point) => ({ icon: point.icon, text: point.text }))} />
    </OnboardingFrame>
  );
}

// DR-34: 임시. 화면 틀과 제목, 설명 부품이 packages/ui에 생기면 이 스타일은 없어진다 (시안 보드 값 그대로).
const styles = StyleSheet.create({ intro: { gap: 10 } });
