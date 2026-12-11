import { QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react-native";
import { createMockPouchi } from "@yongi/pouchi-native/mock";
import type { MockPouchi } from "@yongi/pouchi-native/mock";
import type { ReactElement } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { createSessionStore } from "../lib/session";
import type { SecureStorage, SessionStore } from "../lib/session";
import { createQueryClient, ServicesProvider } from "../lib/services";
import type { AppServices } from "../lib/services";
import type { SseTransport } from "../lib/sse";
import type { PushAdapter } from "../lib/push";
import type { GoogleAuthAdapter } from "../lib/google-auth";
import type { KycPayload, KycRequestOutcome, KycVerifyOutcome, MarooKycClient } from "../lib/maroo-kyc";
import type { PhotosAdapter } from "../lib/photos";
import type { ClipboardAdapter, HapticsAdapter, LinksAdapter } from "../lib/device";
import { createMockApi } from "./mock-api";
import type { MockApi, MockHandler } from "./mock-api";

export const FAKE_CHAIN = 7;
/** 시험의 소개 영상 주소 (가짜, 재생기는 목이라 받지 않는다) */
export const INTRO_VIDEO_TEST_URL = "https://api.test/api/media/intro.mp4";

export function memoryStorage(initial: Record<string, string> = {}): SecureStorage {
  const data = { ...initial };
  return {
    getItemAsync: async (key) => data[key] ?? null,
    setItemAsync: async (key, value) => {
      data[key] = value;
    },
    deleteItemAsync: async (key) => {
      delete data[key];
    },
  };
}

export type TestApp = {
  mockApi: MockApi;
  session: SessionStore;
  pouchi: MockPouchi;
  services: AppServices;
  push: jest.Mocked<PushAdapter>;
  kyc: jest.Mocked<MarooKycClient>;
  google: jest.Mocked<GoogleAuthAdapter>;
  haptics: jest.Mocked<HapticsAdapter>;
  clipboard: jest.Mocked<ClipboardAdapter>;
  links: jest.Mocked<LinksAdapter>;
  photos: jest.Mocked<PhotosAdapter>;
  onAuthRequired: jest.Mock;
};

/** 목 서비스 묶음. 시험마다 필요한 것만 덮어쓴다. */
export function createTestApp(overrides: { handlers?: Record<string, MockHandler>; sse?: SseTransport } = {}): TestApp {
  const onAuthRequired = jest.fn();
  const mockApi = createMockApi(overrides.handlers ?? {}, { onAuthRequired });
  const session = createSessionStore(memoryStorage());
  const pouchi = createMockPouchi();
  pouchi.configure({ apiUrl: "x", tenantId: "t", returnUrl: "r", chainId: FAKE_CHAIN });
  const push: jest.Mocked<PushAdapter> = { hasAsked: jest.fn(async () => false), requestPermission: jest.fn(async () => ({ granted: true, token: "push-token", platform: "ios" as const })), isGranted: jest.fn(async () => true), openSettings: jest.fn(async () => undefined), onOpened: jest.fn((_listener: (deepLink: string) => void) => () => undefined), initialOpened: jest.fn(async () => undefined) };
  const kyc: jest.Mocked<MarooKycClient> = { login: jest.fn(async (_address: string, sign: (message: string) => Promise<string>) => void (await sign("siwe-message"))), request: jest.fn(async (_payload: KycPayload): Promise<KycRequestOutcome> => ({ kind: "sent" })), verify: jest.fn(async (): Promise<KycVerifyOutcome> => ({ kind: "pending" })), clear: jest.fn(async () => undefined) };
  const google: jest.Mocked<GoogleAuthAdapter> = { authorize: jest.fn(async () => ({ code: "auth-code", codeVerifier: "verifier", redirectUri: "com.googleusercontent.apps.test:/oauthredirect" })) };
  const haptics: jest.Mocked<HapticsAdapter> = { impactLight: jest.fn(), success: jest.fn(), warning: jest.fn(), selection: jest.fn() };
  const clipboard: jest.Mocked<ClipboardAdapter> = { copy: jest.fn(async (_text: string) => undefined) };
  const links: jest.Mocked<LinksAdapter> = { openExternal: jest.fn(async (_url: string) => undefined), openTel: jest.fn(async (_number: string) => undefined) };
  const photos: jest.Mocked<PhotosAdapter> = { pick: jest.fn(async (_limit: number) => []), capture: jest.fn(async () => ({ status: "canceled" as const })) };
  const services: AppServices = {
    api: mockApi.client,
    session,
    sse: overrides.sse ?? (() => new Promise<void>(() => undefined)),
    pouchi,
    push,
    kyc,
    google,
    haptics,
    clipboard,
    links,
    photos,
    introVideoUrl: INTRO_VIDEO_TEST_URL,
  };
  return { mockApi, session, pouchi, services, push, kyc, google, haptics, clipboard, links, photos, onAuthRequired };
}

/** 컨테이너를 서비스, 쿼리 캐시와 함께 그린다. */
export async function renderWithApp(ui: ReactElement, app: TestApp, seed: { me?: unknown } = {}) {
  const queryClient = createQueryClient();
  // 캐시는 그리기 전에 채운다 (그린 뒤에 채우면 관찰자에게 늦게 닿아 시험이 흔들린다)
  if (seed.me !== undefined) queryClient.setQueryData(["me"], seed.me);
  queryClient.setDefaultOptions({ ...queryClient.getDefaultOptions(), queries: { ...queryClient.getDefaultOptions().queries, retry: false, gcTime: Infinity }, mutations: { gcTime: Infinity } });
  const result = await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <ServicesProvider services={app.services}>
        <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>
      </ServicesProvider>
    </SafeAreaProvider>,
  );
  return { ...result, queryClient };
}
