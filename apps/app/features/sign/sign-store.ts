import type { ServiceId, SignStep } from "@yongi/shared";
import { create } from "zustand";

/** 서명이 끝나면 어느 경로로 결과를 보내나 (pouchi-sign.md). 지금 만든 길만 둔다. */
export type SignComplete =
  | { kind: "errand"; errandId: string }
  | { kind: "perms"; serviceId: ServiceId }
  | { kind: "pause"; errandId?: string };

export type SignCurrent = { step: SignStep; complete: SignComplete };

type SignStore = {
  current?: SignCurrent;
  /** 서명 창을 연 적 있는 심부름 (돈이 안 나갔다고 잘못 말하지 않으려고. 기기에 남기는 것은 아직 안 한다) */
  opened: Record<string, true>;
  begin: (current: SignCurrent) => void;
  replaceStep: (step: SignStep) => void;
  markOpened: (errandId: string) => void;
  clear: () => void;
};

/** 서명 대기 스토어 (structure.md `useSignStore`). 서명 정보는 URL에 두지 않는다. */
export const useSignStore = create<SignStore>((set) => ({
  opened: {},
  begin: (current) => set({ current }),
  replaceStep: (step) => set((state) => (state.current ? { current: { ...state.current, step } } : state)),
  markOpened: (errandId) => set((state) => ({ opened: { ...state.opened, [errandId]: true } })),
  clear: () => set({ current: undefined }),
}));
