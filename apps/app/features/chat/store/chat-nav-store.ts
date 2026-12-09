import { create } from "zustand";

/**
 * 다른 화면이 대화 탭에 부탁하는 일 두 가지 (DR-93, 화면 안 상태, 서버로 안 간다). 부탁은 대화 탭이 한 번 받아 처리하고 지운다 (늦게 그려져도 놓치지 않는다).
 * - 입력칸에 초점: 용이끼리 이야기 화면의 "꽃용이에게 말하기" (커서와 키보드, 글은 넣지 않는다)
 * - 확인 카드로: "확인하러 가기" (그 심부름의 살아 있는 확인 카드가 보이게 스크롤하고 꽃색 테두리를 1초 켠다. 카드가 이미 닫혔으면 맨 아래)
 */
export type ChatNavStore = {
  focusComposer: boolean;
  requestComposerFocus: () => void;
  clearComposerFocus: () => void;
  /** 확인 카드를 찾을 심부름 */
  confirmErrandId?: string;
  requestConfirmJump: (errandId: string) => void;
  clearConfirmJump: () => void;
};

export const useChatNavStore = create<ChatNavStore>((set) => ({
  focusComposer: false,
  requestComposerFocus: () => set({ focusComposer: true }),
  clearComposerFocus: () => set({ focusComposer: false }),
  requestConfirmJump: (errandId) => set({ confirmErrandId: errandId }),
  clearConfirmJump: () => set({ confirmErrandId: undefined }),
}));
