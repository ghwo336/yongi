import type { ChatItem } from "./chat-state";
import type { TrayItem } from "./photo-tray-store";

type MyItem = Extract<ChatItem, { kind: "user" }>;

/**
 * 고쳐 쓰기 (DR-94): 거절된 말을 입력칸과 미리 보기 칸에 되돌릴 수 있나, 되돌린다면 무엇을.
 * 입력칸에 쓰던 글이나 미리 보기 사진이 이미 있으면 덮어쓰지 않는다 (`null`: 아무것도 하지 않고 말풍선도 남긴다).
 * 그 말에 붙였던 사진은 서버에 이미 올라가 있어서 올라간 칸(done)으로 되돌린다 (다시 올리지 않는다).
 */
export function restoreOf(item: MyItem, current: { draft: string; trayCount: number }, keyBase: number): { text: string; tray: TrayItem[] } | null {
  if (current.draft.trim() !== "" || current.trayCount > 0) return null;
  const tray: TrayItem[] = (item.photos ?? []).map((photo, index) => ({
    key: keyBase * 10 + index,
    file: { uri: photo.url ?? "", name: photo.id + ".jpg", type: "image/jpeg" as const },
    state: "done" as const,
    photoId: photo.id,
    w: photo.w,
    h: photo.h,
  }));
  return { text: item.text, tray };
}
