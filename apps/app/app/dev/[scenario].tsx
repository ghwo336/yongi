import { useQueryClient } from "@tanstack/react-query";
import { Redirect, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { setDevScenario } from "../../lib/dev-fixtures";

/** 개발 전용: 고정 데이터 장면을 고르고 화면으로 보낸다 (`yongi://dev/<장면>?to=/errands`). __DEV__가 아니면 홈으로. */
export default function DevScenario() {
  const { scenario, to } = useLocalSearchParams<{ scenario: string; to?: string }>();
  const queryClient = useQueryClient();
  const [ready] = useState(() => {
    if (!__DEV__) return false;
    setDevScenario(String(scenario));
    queryClient.clear();
    return true;
  });
  return <Redirect href={(ready && to ? to : "/") as "/"} />;
}
