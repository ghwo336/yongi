import NetInfo from "@react-native-community/netinfo";
import type { NetInfoState } from "@react-native-community/netinfo";
import { useEffect } from "react";
import { create } from "zustand";

/**
 * 끊김 신호 하나 (structure.md `useOnline`). 모든 컨테이너가 이것만 읽는다.
 * 기기 네트워크 상태는 `useConnectivityWatch`가 `setOnline`으로 넣는다. 처음 모를 때는 온라인으로 본다.
 */
export const useOnlineStore = create<{ online: boolean; setOnline: (online: boolean) => void }>((set) => ({
  online: true,
  setOnline: (online) => set({ online }),
}));

export function useOnline(): boolean {
  return useOnlineStore((state) => state.online);
}

/** 연결되어 있지 않다고 분명할 때만 끊김 (모름은 온라인: 서버를 못 부르게 막는 쪽이 비싸다). */
export function isOffline(state: Pick<NetInfoState, "isConnected" | "isInternetReachable">): boolean {
  return state.isConnected === false || state.isInternetReachable === false;
}

/** 기기 네트워크 상태를 끊김 신호에 넣는다. 앱 루트에서 한 번만 부른다. */
export function useConnectivityWatch(): void {
  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener((state) => useOnlineStore.getState().setOnline(!isOffline(state)));
    return () => unsubscribe();
  }, []);
}
