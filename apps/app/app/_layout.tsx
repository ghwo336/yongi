import { IBMPlexSansKR_400Regular } from "@expo-google-fonts/ibm-plex-sans-kr";
import { QueryClientProvider } from "@tanstack/react-query";
import { fontFamily } from "@yongi/ui";
import { useFonts } from "expo-font";
import { Stack, useRouter } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useMemo, useRef } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { GateContainer } from "../features/onboarding/containers/GateContainer";
import { ThemeFromMe } from "../features/onboarding/containers/ThemeFromMe";
import { createAppServices } from "../lib/app-services";
import { readAppConfigFromBundle } from "../lib/config";
import { configurePouchi } from "../lib/pouchi";
import { createQueryClient, ServicesProvider } from "../lib/services";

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
    router.replace("/start");
  };
  const services = useMemo(() => {
    const config = readAppConfigFromBundle();
    configurePouchi(config.pouchi);
    return createAppServices(config, () => authRequired.current());
  }, []);

  if (!fontsLoaded) return null;
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ServicesProvider services={services}>
          <QueryClientProvider client={queryClient}>
            <ThemeFromMe>
              <StatusBar style="dark" />
              <Stack screenOptions={{ headerShown: false }} />
              <GateContainer />
            </ThemeFromMe>
          </QueryClientProvider>
        </ServicesProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
