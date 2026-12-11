import { QueryClient } from "@tanstack/react-query";
import { createContext, useContext } from "react";
import type { ReactNode } from "react";
import type { ApiClient } from "./api";
import type { ClipboardAdapter, HapticsAdapter, LinksAdapter } from "./device";
import type { GoogleAuthAdapter } from "./google-auth";
import type { MarooKycClient } from "./maroo-kyc";
import type { PhotosAdapter } from "./photos";
import type { PouchiAdapter } from "./pouchi";
import type { PushAdapter } from "./push";
import type { SessionStore } from "./session";
import type { SseTransport } from "./sse";

/** 앱 바깥과 닿는 것들의 묶음. 컨테이너는 이것을 통해서만 서버, 파우치, OS를 부른다 (시험에서는 목을 끼운다). */
export type AppServices = {
  api: ApiClient;
  session: SessionStore;
  sse: SseTransport;
  pouchi: PouchiAdapter;
  push: PushAdapter;
  /** 마루 KYC 서버 직접 호출 (Y-29). 주소가 없으면 모든 호출이 unconfigured로 던진다. */
  kyc: MarooKycClient;
  google: GoogleAuthAdapter;
  haptics: HapticsAdapter;
  clipboard: ClipboardAdapter;
  links: LinksAdapter;
  photos: PhotosAdapter;
  /** 용이 소개 영상 주소 (DR-113, `lib/intro-video.ts`). 비면 재생 화면은 바로 실패 모양. */
  introVideoUrl: string;
};

const ServicesContext = createContext<AppServices | null>(null);

export function ServicesProvider({ services, children }: { services: AppServices; children: ReactNode }) {
  return <ServicesContext.Provider value={services}>{children}</ServicesContext.Provider>;
}

export function useServices(): AppServices {
  const services = useContext(ServicesContext);
  if (!services) throw new Error("ServicesProvider 안에서만 쓴다");
  return services;
}

const READ_RETRY_DELAYS_MS = [1000, 2000, 4000];

/**
 * 읽기만 네트워크 오류일 때 자동으로 3번 (1초, 2초, 4초), 쓰기는 자동으로 다시 하지 않는다
 * (waiting-and-failure.md "불러오기", CLAUDE.md 9). 서버가 답한 오류(AppError)는 다시 묻지 않는다.
 */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: (count, error) => error.name === "ApiNetworkError" && count < READ_RETRY_DELAYS_MS.length,
        retryDelay: (count) => READ_RETRY_DELAYS_MS[Math.min(count, READ_RETRY_DELAYS_MS.length - 1)] ?? 4000,
        refetchOnWindowFocus: false,
      },
      mutations: { retry: false },
    },
  });
}
