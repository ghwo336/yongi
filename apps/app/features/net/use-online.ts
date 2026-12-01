import { create } from "zustand";

/**
 * 끊김 신호 하나 (structure.md `useOnline`). 모든 컨테이너가 이것만 읽는다.
 * 기기 네트워크 상태(netinfo)를 `setOnline`으로 넣는 연결은 netinfo 의존성이 생길 때 붙인다 (보고에 적었다). 지금은 늘 온라인.
 */
export const useOnlineStore = create<{ online: boolean; setOnline: (online: boolean) => void }>((set) => ({
  online: true,
  setOnline: (online) => set({ online }),
}));

export function useOnline(): boolean {
  return useOnlineStore((state) => state.online);
}
