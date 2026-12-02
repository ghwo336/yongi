// design: Receipt.dc.html 2026-11-30b
// design: RefundReceipt.dc.html 2026-11-30b
import { useLocalSearchParams } from "expo-router";
import { ReceiptContainer } from "../../../features/errands/containers/ReceiptContainer";

/** 영수증 (결제). `?kind=refund`면 환불 영수증 (RefundReceipt 보드, 같은 화면 틀). 조립만. */
export default function ReceiptRoute() {
  const { id, kind } = useLocalSearchParams<{ id: string; kind?: string }>();
  return <ReceiptContainer id={id} {...(kind === "refund" ? { kind: "refund" as const } : {})} />;
}
