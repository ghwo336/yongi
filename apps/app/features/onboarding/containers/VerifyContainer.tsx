import { API_ROUTES } from "@yongi/shared";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { useServices } from "../../../lib/services";
import { MarooKycError } from "../../../lib/maroo-kyc";
import type { KycRequestOutcome } from "../../../lib/maroo-kyc";
import { useUpdateMe } from "../../me/hooks/use-me";
import { useOnline } from "../../net/use-online";
import { useBackAction } from "../hooks/use-back-action";
import { useGoNext } from "../hooks/use-go-next";
import { useIdentityComplete } from "../hooks/use-identity";
import { useLogout } from "../hooks/use-session";
import { formatBirth, formatPhone, shortAddress, validateForm } from "../verify/birth";
import { ChainUnconfirmedView, ExpiredView, FormView, IntroView, ServerErrorView, SignFailView, TakenView, WaitView } from "../verify/VerifyViews";
import type { FormErrors, FormValues } from "../verify/VerifyViews";

type Step = "intro" | "form" | "wait" | "taken" | "expired" | "fail";
/** 실패 화면: sign = 파우치 서명 못 받음 (DR-59), server = KYC 서버에 안 닿음, chain = 승인은 끝났지만 체인에서 아직 확인 안 됨 (DR-57, 2026-12-07 보드) */
type Failure = "sign" | "server" | "chain";
type Busy = "verify" | "request" | "defer" | "logout" | null;

/** 승인을 확인하는 간격 (Claude 제안: 3초, 수동 확인 버튼 없음) */
export const POLL_MS = 3000;
/** 이 시간 안에 확인된 승인이 없으면 만료 화면으로 (Claude 제안: 5분) */
export const WAIT_LIMIT_MS = 5 * 60_000;
/** 서버가 체인 확인을 못 해 SERVICE_UNAVAILABLE을 줬을 때 같은 id로 다시 묻는 간격 (Claude 제안: 15초) */
export const BACKOFF_POLL_MS = 15_000;
/** KYC가 다시 보내기 대기 시간을 주지 않을 때 (Claude 제안) */
export const DEFAULT_RESEND_SEC = 30;

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null;
}

/** KYC가 받는 전화번호 모양 010-0000-0000 */
function hyphenPhone(phone: string): string {
  const d = phone.replace(/\D/g, "");
  return d.slice(0, 3) + "-" + d.slice(3, 7) + "-" + d.slice(7);
}

/**
 * Verify: 본인 인증 (verify.md, 가입 흐름의 `(auth)/verify`와 쌓이는 `verify-identity`). Y-29: 앱이 마루 KYC 서버를 직접 부른다.
 * 소개 -> (KYC 문장 받기, 파우치 서명 한 번, KYC 로그인) -> 정보 입력 -> 휴대폰 승인 대기 (자동 확인) -> 다음 단계.
 * 인증됨은 KYC 응답에서 attestation id를 꺼냈을 때만 우리 서버(`identity/complete`)에 넘기고, 서버가 체인에서 판정한다.
 * 이름, 전화번호, 생년월일은 이 화면 상태와 KYC 호출에만 있다 (우리 서버, 쿼리 캐시, 로그에 없다).
 * KYC 주소가 없거나 서명 창을 못 열면(실제 브리지에 문장 서명이 아직 없다) 소개 화면 그대로 둔다 (닫힌 쪽).
 * 뒤로: 소개에서는 가입 = 로그아웃 후 Start, 쌓이는 화면 = `router.back()`. 다른 단계에서는 한 단계 전으로 (입력 -> 소개, 대기와 실패 -> 입력).
 * 안드로이드 뒤로와 iOS 쓸기는 가입 흐름에서만 이 규칙을 따른다. 쌓이는 화면은 기본 동작(화면 닫기).
 */
export function VerifyContainer({ stacked = false }: { stacked?: boolean } = {}) {
  const router = useRouter();
  const { api, pouchi, kyc } = useServices();
  const identityComplete = useIdentityComplete();
  const updateMe = useUpdateMe();
  const logout = useLogout();
  const goNext = useGoNext();
  const online = useOnline();
  const [step, setStep] = useState<Step>("intro");
  const [busy, setBusy] = useState<Busy>(null);
  const [values, setValues] = useState<FormValues>({ name: "", phone: "", birth: "" });
  const [errors, setErrors] = useState<FormErrors>({});
  const [failure, setFailure] = useState<{ kind: Failure; from: "intro" | "form" }>({ kind: "sign", from: "intro" });
  const [countdown, setCountdown] = useState(0);
  const [resending, setResending] = useState(false);
  const [takenAddress, setTakenAddress] = useState("");
  // 확인 다시 시작 (goNext가 실패했을 때)
  const [pollRun, setPollRun] = useState(0);
  // 나갔다: 그 뒤에 늦게 온 응답으로 이동하거나 서명 창을 열거나 router.back()을 다시 부르지 않는다
  const left = useRef(false);
  const deadline = useRef(0);
  // KYC가 준 attestation id와 내 지갑 주소 (이 화면 안에서만)
  const uid = useRef<string | null>(null);
  const myAddress = useRef("");
  // 이번 KYC 로그인에서 파우치 서명이 막혔다 (소개의 실패 화면을 고른다)
  const signFailed = useRef(false);
  const stepRef = useRef<Step>("intro");
  stepRef.current = step;
  const backRef = useRef<() => Promise<void>>(async () => undefined);
  const { release } = useBackAction(() => void backRef.current(), !stacked);

  // 화면이 지워지면(OS 뒤로, 쓸기 포함) 늦은 응답은 아무것도 하지 않는다
  useEffect(() => {
    left.current = false;
    return () => {
      left.current = true;
    };
  }, []);

  const run = async (kind: Exclude<Busy, null>, work: () => Promise<void>): Promise<void> => {
    if (busy !== null) return;
    setBusy(kind);
    try {
      await work();
    } catch {
      // KYC 주소 없음, 서명 창을 못 엶, 서버 오류: 화면 그대로
    } finally {
      if (!left.current) setBusy(null);
    }
  };

  /** KYC 로그인: 문장 받기, 파우치 서명, 로그인. 내 지갑 주소는 우리 서버가 이미 아는 값을 쓴다. */
  const signIn = async (): Promise<void> => {
    const { address } = await api.call(API_ROUTES.walletGet);
    if (left.current) return;
    myAddress.current = address;
    signFailed.current = false;
    await kyc.login(address, async (message) => {
      if (left.current) throw new Error("left");
      try {
        return await pouchi.signSiweMessage(message);
      } catch (e) {
        signFailed.current = true;
        throw e;
      }
    });
  };

  /** 실패 화면으로 간다. 같은 동작을 사람이 다시 누를 때만 다시 한다 (자동 재시도 없음). */
  const fail = (kind: Failure, from: "intro" | "form"): void => {
    if (left.current) return;
    setFailure({ kind, from });
    setStep("fail");
  };

  const verifyNow = () =>
    run("verify", async () => {
      try {
        await signIn();
      } catch (e) {
        if (signFailed.current && !left.current) fail("sign", "intro");
        else if (e instanceof MarooKycError && e.kind === "unavailable") fail("server", "intro");
        return;
      }
      if (left.current) return;
      setStep("form");
    });

  const startWait = (cooldownSec: number | undefined): void => {
    deadline.current = Date.now() + WAIT_LIMIT_MS;
    uid.current = null;
    setCountdown(cooldownSec ?? DEFAULT_RESEND_SEC);
    setStep("wait");
  };

  /** 요청을 보낸다. KYC 로그인을 잃었으면 서명부터 한 번 다시 하고 한 번만 다시 보낸다 (그래도 안 되면 던진다, 반복 없음). */
  const sendRequest = async (): Promise<KycRequestOutcome | null> => {
    const payload = { name: values.name.trim(), phone: hyphenPhone(values.phone), birthdate: values.birth };
    let result: KycRequestOutcome;
    try {
      result = await kyc.request(payload);
    } catch (e) {
      if (!(e instanceof MarooKycError && e.kind === "unauthorized")) throw e;
      await signIn();
      if (left.current) return null;
      result = await kyc.request(payload);
    }
    return left.current ? null : result;
  };

  const isMine = (address: string): boolean => address.toLowerCase() === myAddress.current.toLowerCase();

  const applyRequest = (result: KycRequestOutcome): void => {
    if (result.kind === "sent") startWait(result.resendCooldownSec);
    else if (isMine(result.address)) {
      // 내 주소로 이미 인증된 상태: 대기로 가서 verify 폴링에서 attestation id를 기다린다
      if (stepRef.current !== "wait") startWait(undefined);
    } else {
      setTakenAddress(result.address);
      setStep("taken");
    }
  };

  const submit = () => {
    const found = validateForm(values, Date.now());
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    return run("request", async () => {
      let result: KycRequestOutcome | null;
      try {
        result = await sendRequest();
      } catch (e) {
        if (signFailed.current && !left.current) fail("sign", "form");
        else if (e instanceof MarooKycError && e.kind === "unavailable") fail("server", "form");
        return;
      }
      if (result !== null) applyRequest(result);
    });
  };

  const resend = async (): Promise<void> => {
    if (resending || countdown > 0 || busy !== null) return;
    setResending(true);
    try {
      const result = await sendRequest();
      // 기다리는 사이 다른 화면으로 갔으면 아무것도 하지 않는다
      if (result === null || stepRef.current !== "wait") return;
      applyRequest(result);
    } catch {
      // 화면 그대로 (사람이 다시 누른다)
    } finally {
      if (!left.current) setResending(false);
    }
  };

  /** 서버가 체인에서 인증됨을 확인했다: 다음 단계로. 이동이 실패하면 확인을 다시 시작한다. */
  const finish = async (): Promise<void> => {
    if (left.current) return;
    if (stacked) {
      left.current = true;
      router.back();
      return;
    }
    left.current = true;
    try {
      await goNext({ beforeLeave: release });
    } catch {
      left.current = false;
      setPollRun((n) => n + 1);
    }
  };
  const finishRef = useRef(finish);
  finishRef.current = finish;
  const completeRef = useRef(identityComplete.mutateAsync);
  completeRef.current = identityComplete.mutateAsync;
  const kycRef = useRef(kyc);
  kycRef.current = kyc;

  // 대기 화면에서만 3초마다 확인. 화면을 떠나거나 단계가 바뀌면 멈춘다. 5분 안에 확인된 승인이 없으면 만료 화면.
  useEffect(() => {
    if (step !== "wait") return undefined;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const alive = (): boolean => !stopped && !left.current;
    let delay = POLL_MS;
    const next = (): void => {
      timer = setTimeout(() => void tick(), delay);
    };
    /** KYC가 준 id를 서버에 넘겨 체인 판정을 받는다. 인증됨이 아니면 계속 기다린다. */
    const confirm = async (attestationUid: string): Promise<"yes" | "no" | "retry"> => {
      try {
        const { identity } = await completeRef.current({ attestationUid });
        delay = POLL_MS;
        return identity.verified ? "yes" : "no";
      } catch (e) {
        // 서버가 체인을 못 읽는다: 같은 id로 계속 두드리지 않고 간격을 늘린다
        if (isRecord(e) && e["code"] === "SERVICE_UNAVAILABLE") delay = BACKOFF_POLL_MS;
        return "retry";
      }
    };
    const tick = async (): Promise<void> => {
      if (!alive()) return;
      if (Date.now() >= deadline.current) {
        // 승인은 끝났는데 체인 확인이 안 되어 시간이 지났다: 체인 확인 안 됨 (id가 없으면 요청 만료)
        if (uid.current !== null) fail("chain", "form");
        else setStep("expired");
        return;
      }
      try {
        if (uid.current === null) {
          const outcome = await kycRef.current.verify();
          if (!alive()) return;
          if (outcome.kind === "expired") {
            setStep("expired");
            return;
          }
          if (outcome.kind === "taken" && !isMine(outcome.address)) {
            setTakenAddress(outcome.address);
            setStep("taken");
            return;
          }
          if (outcome.kind === "verified") uid.current = outcome.attestationUid;
        }
        if (uid.current !== null) {
          const ok = await confirm(uid.current);
          if (!alive()) return;
          if (ok === "no") {
            // 휴대폰 승인은 끝났지만 서버가 체인에서 인증됨으로 보지 않았다 (VerifyChainUnconfirmed)
            fail("chain", "form");
            return;
          }
          if (ok === "yes") {
            stopped = true;
            void kycRef.current.clear().catch(() => undefined); // KYC 쿠키 정리 (best effort)
            await finishRef.current();
            return;
          }
        }
      } catch (e) {
        // KYC 로그인을 잃었으면 더 확인할 것이 없다. 닿지 않음은 다음 확인에서 다시 본다.
        if (alive() && e instanceof MarooKycError && (e.kind === "unauthorized" || e.kind === "unconfigured")) {
          setStep("expired");
          return;
        }
      }
      if (alive()) next();
    };
    next();
    return () => {
      stopped = true;
      if (timer !== undefined) clearTimeout(timer);
    };
  }, [step, pollRun]);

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
    if (step === "fail") return busy === null ? setStep("intro") : undefined;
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
    setValues((v) => ({ ...v, [field]: field === "birth" ? formatBirth(text) : field === "phone" ? formatPhone(text) : text }));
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
  if (step === "fail") {
    const common = { busyLater: busy === "defer", disabled: offline, onBack: goBack, ...(stacked ? {} : { onLater: () => void defer() }) };
    if (failure.kind === "chain") {
      // 다시 확인: 받아 둔 id 그대로 대기 화면으로 돌아가 체인 확인을 다시 시작한다 (새 요청 없음)
      const recheck = () => {
        deadline.current = Date.now() + WAIT_LIMIT_MS;
        setStep("wait");
      };
      return <ChainUnconfirmedView {...common} busy={false} onRetry={recheck} />;
    }
    const retry = () => void (failure.from === "form" ? submit() : verifyNow());
    const FailView = failure.kind === "sign" ? SignFailView : ServerErrorView;
    return <FailView {...common} busy={busy === "verify" || busy === "request"} onRetry={retry} />;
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
