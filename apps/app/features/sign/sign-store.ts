import type { ServiceId, SignStep } from "@yongi/shared";
import { create } from "zustand";

/** 서명이 끝나면 어느 경로로 결과를 보내나 (pouchi-sign.md). 지금 만든 길만 둔다. */
export type SignComplete =
  | { kind: "errand"; errandId: string }
  /** `enabledBefore`: 스위치를 눌러 시작한 서명이면 누르기 전 값. 판정(complete)이 값을 바꿨으면 선택 진동 (feedback.md) */
  | { kind: "perms"; serviceId: ServiceId; enabledBefore?: boolean }
  | { kind: "pause"; errandId?: string }
  /** 계정 지우기: 체인 멈춤 서명 뒤 `DELETE /me` (delete-account.md) */
  | { kind: "deleteAccount" };

export type SignCurrent = { step: SignStep; complete: SignComplete };

type SignStore = {
  current?: SignCurrent;
  begin: (current: SignCurrent) => void;
  replaceStep: (step: SignStep) => void;
  clear: () => void;
};

/** 서명 대기 스토어 (structure.md `useSignStore`). 서명 정보는 URL에 두지 않는다. */
export const useSignStore = create<SignStore>((set) => ({
  begin: (current) => set({ current }),
  replaceStep: (step) => set((state) => (state.current ? { current: { ...state.current, step } } : state)),
  clear: () => set({ current: undefined }),
}));
