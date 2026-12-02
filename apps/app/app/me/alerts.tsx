// design: Alerts.dc.html 2026-11-30b
// design: AlertsOff.dc.html 2026-11-30b
import { AlertsContainer } from "../../features/notifications/containers/AlertsContainer";

/** 알림 설정 (Alerts, AlertsOff 갈래는 컨테이너 안: 기기 알림 권한으로 고른다). 조립만. */
export default function AlertsRoute() {
  return <AlertsContainer />;
}
