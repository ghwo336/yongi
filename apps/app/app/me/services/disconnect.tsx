// design: ServiceDisconnect.dc.html 2026-11-30b
import { useLocalSearchParams } from "expo-router";
import { ServiceDisconnectSheetContainer } from "../../../features/services/containers/ServiceDisconnectSheetContainer";

/** 서비스 연결 끊기 시트 (formSheet). 조립만. */
export default function ServiceDisconnectRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <ServiceDisconnectSheetContainer id={id} />;
}
