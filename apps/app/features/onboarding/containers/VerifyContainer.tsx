import { IdentityBirthSchema, IdentityNameSchema, IdentityPhoneSchema, AppError } from "@yongi/shared";
import type { IdentityCompleteResponse, IdentityRequestResponse } from "@yongi/shared";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { verifyForm } from "../../../copy/Verify";
import { useServices } from "../../../lib/services";
import { useUpdateMe } from "../../me/hooks/use-me";
import { useOnline } from "../../net/use-online";
import { useBackAction } from "../hooks/use-back-action";
import { useGoNext } from "../hooks/use-go-next";
import { useIdentityComplete, useIdentityRequest, useIdentitySignin, useIdentityStart } from "../hooks/use-identity";
import { useLogout } from "../hooks/use-session";
import { formatBirth, shortAddress } from "../verify/birth";
import { ExpiredView, FormView, IntroView, TakenView, WaitView } from "../verify/VerifyViews";
import type { FormErrors, FormValues } from "../verify/VerifyViews";

type Step = "intro" | "form" | "wait" | "taken" | "expired";
type Busy = "verify" | "request" | "defer" | "logout" | null;

/** 승인을 확인하는 간격 (Claude 제안: 3초, 수동 확인 버튼 없음) */
export const POLL_MS = 3000;
/** 이 시간 안에 승인이 없으면 만료 화면으로 (Claude 제안: 5분) */
export const WAIT_LIMIT_MS = 5 * 60_000;

const FIELDS = ["name", "phone", "birth"] as const;

/** 앱이 보내기 전에 잡는 형식 오류 (shared의 서버와 같은 스키마). 미래 날짜도 틀린 것으로 본다. */
function validate(values: FormValues): FormErrors {
  const errors: FormErrors = {};
  if (!IdentityNameSchema.safeParse(values.name).success) errors.name = verifyForm.errors.name;
  if (!IdentityPhoneSchema.safeParse(values.phone.replace(/\s/g, "")).success) errors.phone = verifyForm.errors.phone;
  const today = new Date().toISOString().slice(0, 10).replaceAll("-", ".");
  if (!IdentityBirthSchema.safeParse(values.birth).success || values.birth > today) errors.birth = verifyForm.errors.birth;
  return errors;
}

/**
 * Verify: 본인 인증 (verify.md, 가입 흐름의 `(auth)/verify`와 쌓이는 `verify-identity`). 한 라우트에 단계가 여럿이다:
 * 소개 -> (파우치 서명 한 번, 서버가 마루 KYC에 로그인) -> 정보 입력 -> 휴대폰 승인 대기 (자동 확인) -> 다음 단계.
 * 실패 화면: 이미 다른 지갑으로 인증(taken), 요청 없음, 시간 지남(expired).
 * 서버를 부르는 버튼은 누르면 busy, 그동안 나머지는 비활성. 입력한 이름, 전화번호, 생년월일은 이 화면 상태에만 있고 어디에도 저장하지 않는다.
 * 뒤로: 소개에서는 가입 = 로그아웃 후 Start, 쌓이는 화면 = `router.back()`. 다른 단계에서는 한 단계 전으로 (입력 -> 소개, 대기와 실패 -> 입력).
 * 안드로이드 뒤로와 iOS 쓸기는 가입 흐름에서만 이 규칙을 따른다. 쌓이는 화면은 기본 동작(화면 닫기).
 * 서명 창(파우치)을 못 열면(실제 브리지에 문장 서명이 아직 없다) 소개 화면 그대로 둔다.
 */
export function VerifyContainer({ stacked = false }: { stacked?: boolean } = {}) {
  const router = useRouter();
  const { pouchi } = useServices();
  const identityStart = useIdentityStart();
  const identitySignin = useIdentitySignin();
  const identityRequest = useIdentityRequest();
  const identityComplete = useIdentityComplete();
  const updateMe = useUpdateMe();
  const logout = useLogout();
  const goNext = useGoNext();
  const online = useOnline();
  const [step, setStep] = useState<Step>("intro");
  const [busy, setBusy] = useState<Busy>(null);
  const [values, setValues] = useState<FormValues>({ name: "", phone: "", birth: "" });
  const [errors, setErrors] = useState<FormErrors>({});
  const [countdown, setCountdown] = useState(0);
  const [resending, setResending] = useState(false);
  const [takenAddress, setTakenAddress] = useState("");
  // 나갔다: 그 뒤에 늦게 온 응답으로 이동하거나 router.back()을 다시 부르지 않는다
  const left = useRef(false);
  const deadline = useRef(0);
  const backRef = useRef<() => Promise<void>>(async () => undefined);
  const { release } = useBackAction(() => void backRef.current(), !stacked);

  const run = async (kind: Exclude<Busy, null>, work: () => Promise<void>): Promise<void> => {
    if (busy !== null) return;
    setBusy(kind);
    try {
      await work();
    } catch {
      // 서명 창을 못 엶, 서버 오류: 화면 그대로
    } finally {
      setBusy(null);
    }
  };

  /** KYC 로그인: 서버가 준 문장을 파우치로 서명해 돌려준다 */
  const signIn = async (): Promise<void> => {
    const { message } = await identityStart.mutateAsync();
    if (left.current) return;
    const signature = await pouchi.signSiweMessage(message);
    if (left.current) return;
    await identitySignin.mutateAsync({ message, signature });
  };

  const verifyNow = () =>
    run("verify", async () => {
      await signIn();
      if (left.current) return;
      setStep("form");
    });

  const startWait = (cooldownSec: number): void => {
    deadline.current = Date.now() + WAIT_LIMIT_MS;
    setCountdown(cooldownSec);
    setStep("wait");
  };

  /** 요청을 보낸다. KYC 로그인을 잃었으면(signin) 서명부터 한 번 다시 하고 한 번만 다시 보낸다. */
  const sendRequest = async (): Promise<IdentityRequestResponse | null> => {
    const body = { name: values.name.trim(), phone: values.phone.replace(/\s/g, ""), birth: values.birth };
    let result = await identityRequest.mutateAsync(body);
    if (result.status === "signin") {
      await signIn();
      if (left.current) return null;
      result = await identityRequest.mutateAsync(body);
    }
    return left.current ? null : result;
  };

  const submit = () => {
    const found = validate(values);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    return run("request", async () => {
      try {
        const result = await sendRequest();
        if (result === null) return;
        if (result.status === "sent") startWait(result.resendCooldownSec);
        else if (result.status === "taken") {
          setTakenAddress(result.address);
          setStep("taken");
        }
      } catch (e) {
        // 서버가 칸을 짚어 거절하면 그 칸에 보인다 (VerifyFormError)
        if (e instanceof AppError && e.code === "VALIDATION" && e.field !== undefined && (FIELDS as readonly string[]).includes(e.field)) {
          const field = e.field as keyof FormValues;
          setErrors({ [field]: verifyForm.errors[field] });
        }
      }
    });
  };

  const resend = async (): Promise<void> => {
    if (resending || countdown > 0 || busy !== null) return;
    setResending(true);
    try {
      const result = await sendRequest();
      if (result === null) return;
      if (result.status === "sent") startWait(result.resendCooldownSec);
      else if (result.status === "taken") {
        setTakenAddress(result.address);
        setStep("taken");
      } else setStep("expired");
    } catch {
      // 화면 그대로 (사람이 다시 누른다)
    } finally {
      setResending(false);
    }
  };

  const finish = async (): Promise<void> => {
    if (stacked) {
      if (!left.current) {
        left.current = true;
        router.back();
      }
      return;
    }
    left.current = true;
    await goNext({ beforeLeave: release });
  };

  const onComplete = async (result: IdentityCompleteResponse): Promise<void> => {
    if (result.status === "verified") await finish();
    else if (result.status === "taken") {
      setTakenAddress(result.address);
      setStep("taken");
    } else if (result.status === "expired") setStep("expired");
  };
  // 폴링 효과가 항상 최신 함수를 부른다
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  const completeRef = useRef(identityComplete.mutateAsync);
  completeRef.current = identityComplete.mutateAsync;

  // 대기 화면에서만 3초마다 확인. 화면을 떠나거나 단계가 바뀌면 멈춘다. 5분이 지나면 만료 화면.
  useEffect(() => {
    if (step !== "wait") return undefined;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = async (): Promise<void> => {
      if (stopped || left.current) return;
      if (Date.now() >= deadline.current) {
        setStep("expired");
        return;
      }
      let result: IdentityCompleteResponse | null = null;
      try {
        result = await completeRef.current();
      } catch {
        // 닿지 않음: 다음 확인에서 다시 본다 (읽기라 사용자가 보는 오류 없음)
      }
      if (stopped || left.current) return;
      if (result !== null && result.status !== "pending") {
        stopped = true;
        await onCompleteRef.current(result);
        return;
      }
      timer = setTimeout(() => void tick(), POLL_MS);
    };
    timer = setTimeout(() => void tick(), POLL_MS);
    return () => {
      stopped = true;
      if (timer !== undefined) clearTimeout(timer);
    };
  }, [step]);

  // 다시 보내기 대기 시간: 1초씩 줄어든다
  useEffect(() => {
    if (step !== "wait" || countdown <= 0) return undefined;
    const timer = setTimeout(() => setCountdown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(timer);
  }, [step, countdown]);

  const defer = () =>
    run("defer", async () => {
      await updateMe.mutateAsync({ verifyDeferred: true });
      await goNext({ beforeLeave: release });
    });

  const leaveToLogin = () =>
    run("logout", async () => {
      await logout.mutateAsync();
      release();
      router.replace("/start");
    });

  const back = (): Promise<void> | void => {
    if (step === "form") return busy === null ? setStep("intro") : undefined;
    if (step === "wait" || step === "taken" || step === "expired") return busy === null ? setStep("form") : undefined;
    if (stacked) {
      if (left.current) return;
      left.current = true;
      return router.back();
    }
    return leaveToLogin();
  };

  backRef.current = async () => back();
  const goBack = () => void back();
  const offline = !online;

  const change = (field: keyof FormValues, text: string): void => {
    setValues((v) => ({ ...v, [field]: field === "birth" ? formatBirth(text) : text }));
    setErrors((e) => ({ ...e, [field]: undefined }));
  };

  if (step === "form") {
    return <FormView values={values} errors={errors} busy={busy === "request"} disabled={offline || (busy !== null && busy !== "request")} onChange={change} onSubmit={() => void submit()} onBack={goBack} />;
  }
  if (step === "wait") {
    return <WaitView seconds={countdown} resending={resending} disabled={offline || busy !== null} onResend={() => void resend()} onBack={goBack} />;
  }
  if (step === "taken") {
    return <TakenView address={shortAddress(takenAddress)} busy={busy === "logout"} disabled={offline} onLogin={() => void leaveToLogin()} onBack={goBack} />;
  }
  if (step === "expired") return <ExpiredView onRetry={() => setStep("form")} onBack={goBack} />;
  return (
    <IntroView
      busy={busy === "request" ? null : busy}
      disabled={offline}
      onVerify={() => void verifyNow()}
      {...(stacked ? {} : { onLater: () => void defer() })}
      onBack={goBack}
    />
  );
}
