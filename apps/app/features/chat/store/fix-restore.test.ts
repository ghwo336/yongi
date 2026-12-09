import { restoreOf } from "./fix-restore";
import type { ChatItem } from "./chat-state";

const mine = (patch: Partial<Extract<ChatItem, { kind: "user" }>> = {}): Extract<ChatItem, { kind: "user" }> => ({ kind: "user", key: "k1", clientMessageId: "c1", text: "아주 긴 말", pending: false, failed: false, note: "fix", noteReason: "too_long", ...patch });

describe("restoreOf (고쳐 쓰기, DR-94)", () => {
  it("입력칸과 미리 보기 칸이 비어 있으면 글을 되돌린다", () => {
    expect(restoreOf(mine(), { draft: "", trayCount: 0 }, 1)).toEqual({ text: "아주 긴 말", tray: [] });
    expect(restoreOf(mine(), { draft: "   ", trayCount: 0 }, 1)).toEqual({ text: "아주 긴 말", tray: [] });
  });

  it("쓰던 글이 있거나 미리 보기 사진이 있으면 덮어쓰지 않는다", () => {
    expect(restoreOf(mine(), { draft: "새로 쓰던 글", trayCount: 0 }, 1)).toBeNull();
    expect(restoreOf(mine(), { draft: "", trayCount: 1 }, 1)).toBeNull();
  });

  it("붙었던 사진은 올라간 칸(done)으로 되돌린다 (id, 크기 그대로)", () => {
    const out = restoreOf(mine({ photos: [{ id: "ph1", w: 150, h: 200, url: "file:///a.jpg" }, { id: "ph2", w: 300, h: 100, url: "file:///b.jpg" }] }), { draft: "", trayCount: 0 }, 5);
    expect(out?.tray).toMatchObject([
      { photoId: "ph1", state: "done", w: 150, h: 200, file: { uri: "file:///a.jpg" } },
      { photoId: "ph2", state: "done", w: 300, h: 100 },
    ]);
    expect(new Set(out?.tray.map((t) => t.key)).size).toBe(2);
  });
});
