import { create } from "zustand";

/** 입력 중인 글 (화면 안 상태, 서버로 안 간다). structure.md: zustand는 입력 초안과 UI 토글만. */
export type DraftStore = {
  draft: string;
  setDraft: (text: string) => void;
};

export const useDraftStore = create<DraftStore>((set) => ({
  draft: "",
  setDraft: (text) => set({ draft: text }),
}));
