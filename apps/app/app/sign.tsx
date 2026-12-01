// design: PouchiSign.dc.html 2026-11-30b
import { SignContainer } from "../features/sign/containers/SignContainer";

/** 파우치 서명 기다림 (한도 승인, 결제 승인: PouchiSignPay 보드와 같은 화면, 요약 줄만 서버 값). 조립만. */
export default function SignRoute() {
  return <SignContainer />;
}
