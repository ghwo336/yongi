import { color } from "@yongi/ui";
import { StyleSheet, View } from "react-native";
import { ChainUnconfirmedView, ExpiredView, FormView, IntroView, ServerErrorView, SignFailView, TakenView, WaitView } from "../../features/onboarding/verify/VerifyViews";

/**
 * 개발 전용 (고정 데이터 모드): 본인 인증 단계는 버튼을 눌러야 나와서 모의 화면에서 닿지 않는다. 같은 보기 부품을 빈 동작으로 덮어 그려 겉모습만 찍는다.
 * 이름: intro, intro-stacked, form, form-error, wait, wait-resend, taken, expired, sign, server, chain.
 */
const noop = (): void => undefined;
const retry = { busy: false, busyLater: false, disabled: false, onRetry: noop, onBack: noop };

export function VerifyGallery({ name }: { name: string }) {
  const [kind, variant] = name.split(":");
  if (kind !== "verify") return null;
  const body = (() => {
    switch (variant) {
      case "intro-stacked":
        return <IntroView busy={null} disabled={false} onBack={noop} onVerify={noop} />;
      case "form":
        return <FormView values={{ name: "", phone: "", birth: "" }} errors={{}} busy={false} disabled={false} onBack={noop} onChange={noop} onSubmit={noop} />;
      case "form-filled":
        return <FormView values={{ name: "김호재", phone: "010-1234-5678", birth: "19900101" }} errors={{}} busy={false} disabled={false} onBack={noop} onChange={noop} onSubmit={noop} />;
      case "form-error":
        return <FormView values={{ name: "김호재", phone: "010-12", birth: "19900101" }} errors={{ phone: true }} busy={false} disabled={false} onBack={noop} onChange={noop} onSubmit={noop} />;
      case "wait":
        return <WaitView seconds={24} resending={false} disabled={false} onBack={noop} onResend={noop} />;
      case "wait-resend":
        return <WaitView seconds={0} resending={false} disabled={false} onBack={noop} onResend={noop} />;
      case "taken":
        return <TakenView address="0x9c2e…41ab" busy={false} disabled={false} onBack={noop} onLogin={noop} />;
      case "expired":
        return <ExpiredView onBack={noop} onRetry={noop} />;
      case "sign":
        return <SignFailView {...retry} onLater={noop} />;
      case "server":
        return <ServerErrorView {...retry} onLater={noop} />;
      case "chain":
        return <ChainUnconfirmedView {...retry} onLater={noop} />;
      default:
        return <IntroView busy={null} disabled={false} onBack={noop} onVerify={noop} onLater={noop} />;
    }
  })();
  return <View style={styles.fill}>{body}</View>;
}

const styles = StyleSheet.create({ fill: { flex: 1, backgroundColor: color.bg } });
