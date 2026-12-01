// design: Grant.dc.html 2026-11-30b
import { useLocalSearchParams } from "expo-router";
import { GrantContainer } from "../../features/perms/containers/GrantContainer";

/** 쓸 돈 정하기 시트 (Grant 보드. GrantEdit 단계는 시안 부품이 없어 만들지 않았다). 조립만. */
export default function GrantRoute() {
  const { serviceId } = useLocalSearchParams<{ serviceId: string }>();
  return <GrantContainer serviceId={serviceId} />;
}
