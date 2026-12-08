import { CHAT_PHOTO_MAX_PER_MESSAGE } from "@yongi/shared";
import { create } from "zustand";
import type { PickedPhoto } from "../../../lib/photos";

/** 미리 보기 칸 하나. `queued`는 올리기를 기다리는 것 (동시에 2장까지 올린다, photo-tray.md). */
export type TrayItem = {
  key: number;
  file: PickedPhoto;
  state: "queued" | "uploading" | "done" | "failed";
  photoId?: string;
  w?: number;
  h?: number;
  /** 서버가 거절한 이유 (한도면 알림 글이 다르다) */
  failure?: "limit" | "other";
};

/** 알림 한 줄 (실패 > 크기 > 장수 순으로 하나만 보인다, PhotoStates). 실패 알림은 칸 상태에서 나오고, 여기는 크기와 장수 */
export type TrayNotice = "tooLarge" | "tooMany";

export type PhotoTrayStore = {
  items: TrayItem[];
  notice?: TrayNotice;
  /** 고른 사진을 넣는다. 4장을 넘는 것은 넣지 않고 알림, `tooLarge`는 원본 20MB 초과로 넣지 않은 장수 */
  add: (files: PickedPhoto[], tooLarge?: number) => void;
  remove: (key: number) => void;
  patch: (key: number, patch: Partial<TrayItem>) => void;
  /** 실패한 칸을 다시 올린다 (사람이 누를 때만) */
  retry: (key: number) => void;
  clear: () => void;
  /** 보내기가 실패했을 때 올려 둔 칸을 되돌린다 */
  restore: (items: TrayItem[]) => void;
};

let seq = 0;

export const usePhotoTrayStore = create<PhotoTrayStore>((set) => ({
  items: [],
  add: (files, tooLarge = 0) =>
    set((state) => {
      const room = Math.max(0, CHAT_PHOTO_MAX_PER_MESSAGE - state.items.length);
      const taken = files.slice(0, room);
      const next: TrayItem[] = taken.map((file) => {
        seq += 1;
        return { key: seq, file, state: "queued" };
      });
      const notice: TrayNotice | undefined = tooLarge > 0 ? "tooLarge" : files.length > room ? "tooMany" : undefined;
      return { items: [...state.items, ...next], notice };
    }),
  remove: (key) =>
    set((state) => {
      const { notice: _notice, ...rest } = state;
      return { ...rest, items: state.items.filter((item) => item.key !== key) };
    }),
  patch: (key, patch) => set((state) => ({ items: state.items.map((item) => (item.key === key ? { ...item, ...patch } : item)) })),
  retry: (key) => set((state) => ({ items: state.items.map((item) => (item.key === key && item.state === "failed" ? { ...item, state: "queued" } : item)) })),
  clear: () => set({ items: [], notice: undefined }),
  restore: (items) => set({ items, notice: undefined }),
}));

/** 올리는 중이거나 실패한 칸이 있으면 보낼 수 없다 */
export const trayBlocksSend = (items: TrayItem[]): boolean => items.some((item) => item.state !== "done");
