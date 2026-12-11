import { IBMPlexSansKR_400Regular, IBMPlexSansKR_500Medium, IBMPlexSansKR_600SemiBold, IBMPlexSansKR_700Bold } from "@expo-google-fonts/ibm-plex-sans-kr";
import { color, fontFamilyFor } from "@yongi/ui";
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
import type * as DevWatcherModule from "../lib/dev-fixtures/DevWatcher";
import type * as DevFixtures from "../lib/dev-fixtures";
import type * as PouchiMock from "@yongi/pouchi-native/mock";
import { configurePouchi } from "../lib/pouchi";
import { createQueryClient } from "../lib/services";

void SplashScreen.preventAutoHideAsync();

/** 시안 Grant, Cancel, DisputeSheet: 화면 아래에서 내용만큼 올라오는 시트, 위 모서리 28, 손잡이. 뒤 대화는 어둡게 보인다 (formSheet 기본은 Android에서 화면을 다 덮었다) */
const SHEET = { presentation: "formSheet", sheetAllowedDetents: "fitToContents", sheetCornerRadius: 28, sheetGrabberVisible: true, contentStyle: { backgroundColor: color.bg } } as const;

/** 개발 전용 고정 데이터 모드에서만 (release 번들에서는 __DEV__가 거짓이라 읽히지 않는다) */
function DevWatcherLazy() {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { DevWatcher } = require("../lib/dev-fixtures/DevWatcher") as typeof DevWatcherModule;
  return <DevWatcher />;
}

/** 틀 파일: 글꼴, 토큰(테마), QueryClient, 서비스, 세션 문지기만 둔다 (화면 부품 없음). */
export default function RootLayout() {
  const router = useRouter();
  const queryClient = useMemo(() => createQueryClient(), []);
  // 굵기마다 다른 파일이라 굵기별 이름으로 싣는다 (packages/ui Text가 fontWeight로 이름을 고른다)
  const [fontsLoaded] = useFonts({
    [fontFamilyFor("400")]: IBMPlexSansKR_400Regular,
    [fontFamilyFor("500")]: IBMPlexSansKR_500Medium,
    [fontFamilyFor("600")]: IBMPlexSansKR_600SemiBold,
    [fontFamilyFor("700")]: IBMPlexSansKR_700Bold,
  });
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
    const real = createAppServices(config, () => authRequired.current());
    // 개발 전용 고정 데이터 (화면 겉모습 점검, release 번들에서는 __DEV__가 거짓이라 불리지 않는다)
    if (__DEV__ && process.env.EXPO_PUBLIC_DEV_FIXTURES === "1") {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      return (require("../lib/dev-fixtures") as typeof DevFixtures).devFixtureServices(real);
    }
    return real;
  }, []);

  if (!fontsLoaded) return null;
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <AppRoot services={services} queryClient={queryClient}>
          <StatusBar style="dark" />
          {__DEV__ && process.env.EXPO_PUBLIC_DEV_FIXTURES === "1" ? <DevWatcherLazy /> : null}
          <Stack screenOptions={{ headerShown: false }}>
            {/* DR-99: 탭 화면(메뉴바가 보이는 다섯 화면)에는 뒤가 없다. iOS 뒤로 쓸기를 끈다 (가장자리 쓸기는 탭 밀기 몫) */}
            <Stack.Screen name="(tabs)" options={{ gestureEnabled: false }} />
            {/* Y-27: iOS 쓸어 닫기는 표시 방식 변경이 필요해 DR-52 대기 */}
            <Stack.Screen name="sign" options={{ presentation: "fullScreenModal", gestureEnabled: false }} />
            <Stack.Screen name="grant/[serviceId]" options={SHEET} />
            <Stack.Screen name="errands/[id]/cancel" options={SHEET} />
            <Stack.Screen name="errands/[id]/withdraw" options={SHEET} />
            <Stack.Screen name="errands/[id]/option/[optionId]" options={SHEET} />
            <Stack.Screen name="errands/[id]/order-options" options={SHEET} />
            <Stack.Screen name="market/dispute/[id]" options={SHEET} />
            <Stack.Screen name="market/not-met/[id]" options={SHEET} />
            <Stack.Screen name="me/services/disconnect" options={SHEET} />
            <Stack.Screen name="chat-menu" options={SHEET} />
            <Stack.Screen name="chat/photo-source" options={SHEET} />
            <Stack.Screen name="chat/photo-camera-denied" options={SHEET} />
            <Stack.Screen name="chat/photo/[messageId]" options={{ presentation: "fullScreenModal" }} />
            {/* DR-113: 용이 소개 영상. iOS 아래로 쓸어 닫기는 화면이 한다 (fullScreenModal은 OS 쓸기가 없다), 안드로이드 뒤로는 기본 */}
            <Stack.Screen name="me/intro-video" options={{ presentation: "fullScreenModal" }} />
          </Stack>
        </AppRoot>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
