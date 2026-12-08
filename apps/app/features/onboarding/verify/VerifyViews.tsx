import { BlockButton, IconPointList, PulseDots, ScreenFrame, ScreenTitle, TextButton, TextField, TopBar, YongiChip, color, fontFamily, fontSize, size } from "@yongi/ui";
import type { ReactNode } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { common } from "../../../copy/common";
import { verify, verifyChainUnconfirmed, verifyExpired, verifyForm, verifyServerError, verifySignFail, verifyTaken, verifyWait } from "../../../copy/Verify";
import { KeyboardAvoider } from "../../../lib/keyboard";
import { AddressPanel, IconCircle, NoticePanel } from "./VerifyParts";

type Back = { onBack: () => void };

/** Verify, VerifyStacked 보드: 소개. 쌓이는 화면은 "나중에"가 없다 (onLater가 없으면 안 그린다). */
export function IntroView(props: Back & { busy: "verify" | "defer" | "logout" | null; disabled: boolean; onVerify: () => void; onLater?: () => void }) {
  const { busy, disabled } = props;
  return (
    <ScreenFrame
      gap={24}
      head={<TopBar backLabel={common.back} onBack={props.onBack} />}
      bottom={
        <>
          <BlockButton size="md" label={verify.cta} busy={busy === "verify"} disabled={disabled || (busy !== null && busy !== "verify")} onPress={props.onVerify} />
          {props.onLater ? <TextButton tone="muted" label={common.later} busy={busy === "defer"} disabled={disabled || (busy !== null && busy !== "defer")} onPress={props.onLater} /> : null}
        </>
      }
    >
      <View style={styles.chipTitle}>
        <YongiChip species="flower" text={verify.chip} />
        <ScreenTitle size="title2" title={verify.title} description={verify.desc} />
      </View>
      <IconPointList marker="icon" panel divided items={verify.points.map((point) => ({ icon: point.icon, text: point.text }))} />
    </ScreenFrame>
  );
}

export type FormValues = { name: string; phone: string; birth: string };
/** 틀린 칸 (VerifyFormError 패턴: 틀린 칸만 1.5px danger 테두리와 danger 안내 글) */
export type FormErrors = Partial<Record<keyof FormValues, boolean>>;

/** VerifyForm, VerifyFormError 보드: 정보 입력 */
export function FormView(props: Back & { values: FormValues; errors: FormErrors; busy: boolean; disabled: boolean; onChange: (field: keyof FormValues, text: string) => void; onSubmit: () => void }) {
  const { values, errors } = props;
  return (
    <KeyboardAvoider>
      <ScreenFrame
        gap={18}
        topPad={8}
        head={<TopBar backLabel={common.back} onBack={props.onBack} />}
        bottomPadTop={12}
        bottom={<BlockButton size="md" label={verifyForm.cta} busy={props.busy} disabled={props.disabled} onPress={props.onSubmit} />}
      >
        <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={styles.form}>
          <View style={styles.chipTitle}>
            <YongiChip species="flower" text={verifyForm.chip} />
            <ScreenTitle size="title2" title={verifyForm.title} description={verifyForm.desc} />
          </View>
          {/* 보드의 값 글자는 세 칸 모두 17, 600: TextField의 kind="date"가 그 글자다 (이름과 전화번호도 같게 쓴다) */}
          <TextField kind="date" label={verifyForm.name.label} help={verifyForm.name.hint} placeholder={verifyForm.name.placeholder} value={values.name} error={errors.name ? verifyForm.errors.name : undefined} onChangeText={(t) => props.onChange("name", t)} />
          <TextField kind="date" keyboard="tel" label={verifyForm.phone.label} placeholder={verifyForm.phone.placeholder} value={values.phone} error={errors.phone ? verifyForm.errors.phone : undefined} onChangeText={(t) => props.onChange("phone", t)} />
          <TextField kind="date" keyboard="number" label={verifyForm.birth.label} placeholder={verifyForm.birth.placeholder} value={values.birth} error={errors.birth ? verifyForm.errors.birth : undefined} onChangeText={(t) => props.onChange("birth", t)} />
          <NoticePanel title={verifyForm.noticeTitle} desc={verifyForm.noticeDesc} />
        </ScrollView>
      </ScreenFrame>
    </KeyboardAvoider>
  );
}

/** VerifyWait 보드: 휴대폰 승인 대기. 다시 보내기는 대기 시간(seconds)이 지나면 글자 버튼이 된다. */
export function WaitView(props: Back & { seconds: number; resending: boolean; disabled: boolean; onResend: () => void }) {
  return (
    <ScreenFrame
      centered
      gap={20}
      side={36}
      bottomGap={6}
      bottomPadTop={12}
      head={<TopBar backLabel={common.back} onBack={props.onBack} />}
      bottom={
        props.seconds > 0 ? (
          <View style={styles.cooldown}>
            <Text style={styles.cooldownText}>{verifyWait.resendTemplate.replace("{seconds}", String(props.seconds))}</Text>
          </View>
        ) : (
          <TextButton tone="muted" label={verifyWait.resend} busy={props.resending} disabled={props.disabled} onPress={props.onResend} />
        )
      }
    >
      <IconCircle icon="smartphone" tone="accent" />
      <ScreenTitle size="title3" center title={verifyWait.title} description={verifyWait.desc} />
      <View accessible accessibilityLabel={common.waiting}>
        <PulseDots size={8} count={3} tone="accent" />
      </View>
    </ScreenFrame>
  );
}

function FailFrame({ side, title, desc, panel, onBack, children }: Back & { side: number; title: string; desc: string; panel?: ReactNode; children: ReactNode }) {
  return (
    <ScreenFrame
      centered
      gap={18}
      side={side}
      bottomPadTop={12}
      head={<TopBar backLabel={common.back} onBack={onBack} />}
      bottom={children}
    >
      <IconCircle icon="info" tone="gray" />
      <ScreenTitle size="title3" center title={title} description={desc} />
      {panel}
    </ScreenFrame>
  );
}

/** VerifySignFail, VerifyServerError, VerifyChainUnconfirmed 보드 (2026-12-07): 같은 틀. "나중에"는 쌓이는 화면에는 없다 (onLater가 없으면 안 그린다). */
function RetryFail({ title, desc, cta, busy, busyLater, disabled, onRetry, onLater, onBack }: Back & { title: string; desc: string; cta: string; busy: boolean; busyLater: boolean; disabled: boolean; onRetry: () => void; onLater?: () => void }) {
  return (
    <FailFrame side={36} title={title} desc={desc} onBack={onBack}>
      <BlockButton size="md" label={cta} busy={busy} disabled={disabled || busyLater} onPress={onRetry} />
      {onLater ? <TextButton tone="muted" label={common.later} busy={busyLater} disabled={disabled || busy} onPress={onLater} /> : null}
    </FailFrame>
  );
}

type RetryProps = Back & { busy: boolean; busyLater: boolean; disabled: boolean; onRetry: () => void; onLater?: () => void };

/** VerifySignFail 보드 (DR-59): 파우치에서 서명을 받지 못했다 */
export function SignFailView(props: RetryProps) {
  return <RetryFail {...props} title={verifySignFail.title} desc={verifySignFail.desc} cta={verifySignFail.cta} />;
}

/** VerifyServerError 보드 (DR-57): KYC 서버에 닿지 않았다 */
export function ServerErrorView(props: RetryProps) {
  return <RetryFail {...props} title={verifyServerError.title} desc={verifyServerError.desc} cta={verifyServerError.cta} />;
}

/** VerifyChainUnconfirmed 보드 (DR-57): 휴대폰 승인은 끝났지만 체인에서 아직 확인 안 됨 */
export function ChainUnconfirmedView(props: RetryProps) {
  return <RetryFail {...props} title={verifyChainUnconfirmed.title} desc={verifyChainUnconfirmed.desc} cta={verifyChainUnconfirmed.cta} />;
}

/** VerifyTaken 보드: 이미 다른 지갑으로 인증 */
export function TakenView(props: Back & { address: string; busy: boolean; disabled: boolean; onLogin: () => void }) {
  return (
    <FailFrame
      side={32}
      title={verifyTaken.title}
      desc={verifyTaken.desc}
      panel={<AddressPanel label={verifyTaken.panelLabel} address={props.address} />}
      onBack={props.onBack}
    >
      <BlockButton size="md" label={verifyTaken.cta} busy={props.busy} disabled={props.disabled} onPress={props.onLogin} />
      <TextButton tone="muted" label={common.back} disabled={props.busy} onPress={props.onBack} />
    </FailFrame>
  );
}

/** VerifyExpired 보드: 요청 없음 또는 시간 지남 */
export function ExpiredView(props: Back & { onRetry: () => void }) {
  return (
    <FailFrame side={36} title={verifyExpired.title} desc={verifyExpired.desc} onBack={props.onBack}>
      <BlockButton size="md" label={verifyExpired.cta} onPress={props.onRetry} />
      <TextButton tone="muted" label={common.back} onPress={props.onBack} />
    </FailFrame>
  );
}

const styles = StyleSheet.create({
  chipTitle: { gap: 10 },
  form: { gap: 18, paddingBottom: 12 },
  cooldown: { height: size.touchMin, alignItems: "center", justifyContent: "center" },
  cooldownText: { fontFamily, fontSize: fontSize.body, color: color.chevron },
});
