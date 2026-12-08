import { create } from "zustand";

/** 대화 목록이 맨 아래인지 (화면 안 상태, 서버로 안 간다). 목록(ChatThreadContainer)이 쓰고 입력창 위 흐림(ComposerContainer)이 읽는다 (DR-84). */
export type ScrollStore = {
  atBottom: boolean;
  setAtBottom: (atBottom: boolean) => void;
};

export const useScrollStore = create<ScrollStore>((set) => ({
  atBottom: true,
  setAtBottom: (atBottom) => set({ atBottom }),
}));
