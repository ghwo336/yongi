import { create } from "zustand";

/** 입력 중인 글 (화면 안 상태, 서버로 안 간다). structure.md: zustand는 입력 초안과 UI 토글만. */
export type DraftStore = {
  draft: string;
  setDraft: (text: string) => void;
  /** 상세의 "꽃용이에게 말하기"로 대화에 왔을 때, 다음 메시지 하나에만 붙는 심부름 (보낸 뒤 지운다. 붙었다는 표시는 시안에 없다) */
  contextErrandId?: string;
  setContextErrandId: (id: string | undefined) => void;
  /** 상대 물음에 답하는 중 (DR-102): 인용 카드의 "답하기"가 켜고, 입력칸 위 띠의 x나 보낸 뒤에 끈다. 켜져 있는 동안 보낸 말만 `replyTo`로 상대에게 간다 */
  replyTo?: { questionId: string; peerName: string };
  setReplyTo: (target: { questionId: string; peerName: string } | undefined) => void;
};

export const useDraftStore = create<DraftStore>((set) => ({
  draft: "",
  setDraft: (text) => set({ draft: text }),
  setContextErrandId: (id) => set({ contextErrandId: id }),
  setReplyTo: (target) => set({ replyTo: target }),
}));
