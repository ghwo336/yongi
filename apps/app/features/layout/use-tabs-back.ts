import { useRouter, useSegments } from "expo-router";
import { useEffect } from "react";
import { BackHandler } from "react-native";

/**
 * 탭 화면에서 안드로이드 뒤로 (navigation.md): 대화 탭이 아니면 대화 탭으로, 대화 탭이면 OS 기본(앱을 백그라운드로, 종료 확인 없음).
 * 탭 위에 쌓인 화면이나 시트가 있으면(주소가 탭이 아님) 건드리지 않는다. 탭 틀에서 한 번만 부른다.
 */
export function useTabsBack(): void {
  const router = useRouter();
  const segments = useSegments() as string[];
  const onOtherTab = segments[0] === "(tabs)" && segments[1] !== undefined && segments[1] !== "index";
  useEffect(() => {
    if (!onOtherTab) return undefined;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      router.navigate("/");
      return true;
    });
    return () => subscription.remove();
  }, [onOtherTab, router]);
}
