import { create } from "zustand";

/** 문지기가 정한 첫 행선지 (정하기 전에는 undefined). 푸시 링크처럼 앱이 열릴 때 오는 이동이 문지기를 앞지르지 않게 기다리는 데 쓴다. */
export const useGateStore = create<{ destination: string | undefined; decide: (destination: string) => void; reset: () => void }>((set) => ({
  destination: undefined,
  decide: (destination) => set({ destination }),
  reset: () => set({ destination: undefined }),
}));
