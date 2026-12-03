import { IBMPlexSansKR_400Regular } from "@expo-google-fonts/ibm-plex-sans-kr";
import { fontFamily } from "@yongi/ui";
import { useFonts } from "expo-font";
import { Stack, useRouter } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useMemo, useRef } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { resetInterjectState } from "../features/chat/hooks/use-interject";
import { resetSendMessageState } from "../features/chat/hooks/use-send-message";
import { AppRoot } from "../features/onboarding/containers/AppRoot";
import { createAppServices } from "../lib/app-services";
import { readAppConfigFromBundle } from "../lib/config";
import { setPouchiNative } from "@yongi/pouchi-native";
import type * as PouchiMock from "@yongi/pouchi-native/mock";
import { configurePouchi } from "../lib/pouchi";
import { createQueryClient } from "../lib/services";

void SplashScreen.preventAutoHideAsync();

/** 틀 파일: 글꼴, 토큰(테마), QueryClient, 서비스, 세션 문지기만 둔다 (화면 부품 없음). */
export default function RootLayout() {
  const router = useRouter();
  const queryClient = useMemo(() => createQueryClient(), []);
  const [fontsLoaded] = useFonts({ [fontFamily]: IBMPlexSansKR_400Regular });
  const authRequired = useRef<() => void>(() => undefined);
  authRequired.current = () => {
    // Q-30 (Claude 제안, 호재 님 확인 필요): 세션이 만료되면 바로 Start로 보낸다. 입력 중 글은 버린다.
    void services.session.clear();
    queryClient.clear();
    resetSendMessageState();
    resetInterjectState();
    router.replace("/start");
  };
  const services = useMemo(() => {
    const config = readAppConfigFromBundle();
    // 목 모드는 명시적으로 켠 개발 빌드에서만 (readAppConfig가 그 밖에서는 거절한다). 기본은 NOT_IMPLEMENTED
    // 목은 개발 빌드 번들에서만 읽는다 (release 번들에는 들어가지 않는다)
    if (__DEV__ && config.pouchiMock) {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { createMockPouchi } = require("@yongi/pouchi-native/mock") as typeof PouchiMock;
      setPouchiNative(createMockPouchi());
    }
    configurePouchi(config.pouchi);
    return createAppServices(config, () => authRequired.current());
  }, []);

  if (!fontsLoaded) return null;
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <AppRoot services={services} queryClient={queryClient}>
          <StatusBar style="dark" />
          <Stack screenOptions={{ headerShown: false }}>
            {/* Y-27: iOS 쓸기로 닫을 수 있다. 쓸어 닫음은 SignContainer의 useBackAction이 받아 취소 버튼, 안드로이드 뒤로와 같이 처리한다 */}
            <Stack.Screen name="sign" options={{ presentation: "fullScreenModal", gestureEnabled: true }} />
            <Stack.Screen name="grant/[serviceId]" options={{ presentation: "formSheet" }} />
            <Stack.Screen name="errands/[id]/cancel" options={{ presentation: "formSheet" }} />
            <Stack.Screen name="market/dispute/[id]" options={{ presentation: "formSheet" }} />
            <Stack.Screen name="me/services/disconnect" options={{ presentation: "formSheet" }} />
          </Stack>
        </AppRoot>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
