import { QueryClientProvider } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { usePushOpen } from "../../notifications/hooks/use-push-open";
import { useConnectivityWatch } from "../../net/use-online";
import { ServicesProvider, useServices } from "../../../lib/services";
import type { AppServices } from "../../../lib/services";
import { GateContainer } from "./GateContainer";
import { ThemeFromMe } from "./ThemeFromMe";

/**
 * 저장된 세션을 읽은 뒤에야 화면(보호된 요청)을 그린다. 읽기 전에 나간 요청은 토큰이 없어 401을 받고,
 * 그것이 로그아웃으로 이어지면 앱을 다시 켤 때마다 로그아웃된다 (세션은 secure-store에서 비동기로 올라온다).
 */
function SessionReady({ children }: { children: ReactNode }) {
  const { session } = useServices();
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let alive = true;
    void session
      .load()
      .catch(() => null)
      .then(() => {
        if (alive) setReady(true);
      });
    return () => {
      alive = false;
    };
  }, [session]);
  return ready ? <>{children}</> : null;
}

/** 푸시를 눌러 열린 앱은 그 링크의 화면으로 (세션을 읽은 뒤, 서비스 묶음 안에서). 그리는 것은 없다. */
function PushOpenWatch() {
  usePushOpen();
  return null;
}

/** 루트 틀의 알맹이: 서비스, 쿼리 캐시, 세션 읽기, 테마, 문지기. `_layout.tsx`가 `<Stack />`을 children으로 넣는다. */
export function AppRoot({ services, queryClient, children }: { services: AppServices; queryClient: QueryClient; children: ReactNode }) {
  useConnectivityWatch();
  return (
    <ServicesProvider services={services}>
      <QueryClientProvider client={queryClient}>
        <SessionReady>
          <ThemeFromMe>
            {children}
            <GateContainer />
            <PushOpenWatch />
          </ThemeFromMe>
        </SessionReady>
      </QueryClientProvider>
    </ServicesProvider>
  );
}
