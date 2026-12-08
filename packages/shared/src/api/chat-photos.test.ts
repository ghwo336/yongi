import { describe, expect, it } from "vitest";
import { ChatHistoryItemSchema } from "../events/chat";
import { WriteCardSchema } from "../events/write";
import { AppErrorCode, httpStatusFor } from "../errors";
import {
  CHAT_PHOTO_MAX_PER_MESSAGE,
  CHAT_PHOTO_UPLOAD_MAX_BYTES,
  ChatPhotoUploadSchema,
  ChatPhotoUrlSchema,
  ChatPhotoViewSchema,
} from "./chat-photos";
import { API_ROUTES } from "./routes";
import { ChatMessageBodySchema } from "./routes-errands";

const ID = "0190a2b2-0000-7000-8000-000000000001";

describe("대화 사진 계약 (Y-35)", () => {
  it("경로: 올리기는 multipart, 주소 다시 받기는 id 칸", () => {
    expect(API_ROUTES.chatPhotos).toMatchObject({ method: "POST", path: "/chat/photos", auth: "session", multipart: true });
    expect(API_ROUTES.chatPhotoGet).toMatchObject({ method: "GET", path: "/chat/photos/:id", auth: "session" });
    expect(ChatPhotoUploadSchema.safeParse({ photoId: "p", w: 1600, h: 900, url: "https://x" }).success).toBe(true);
    expect(ChatPhotoUploadSchema.safeParse({ photoId: "p", w: 0, h: 900, url: "https://x" }).success).toBe(false);
    expect(ChatPhotoUrlSchema.safeParse({ url: "https://x" }).success).toBe(true);
    expect(CHAT_PHOTO_UPLOAD_MAX_BYTES).toBe(5 * 1024 * 1024);
  });

  it("오류 코드 셋은 업무 거절(409)", () => {
    for (const c of ["CHAT_PHOTO_INVALID", "CHAT_PHOTO_TOO_LARGE", "CHAT_PHOTO_LIMIT"] as const) {
      expect(AppErrorCode.safeParse(c).success).toBe(true);
      expect(httpStatusFor(c)).toBe(409);
    }
  });

  it("메시지 본문: 사진이 있으면 글이 비어도 되고, 없으면 글이 있어야 한다", () => {
    expect(ChatMessageBodySchema.safeParse({ text: "", clientMessageId: "c", photoIds: [ID] }).success).toBe(true);
    expect(ChatMessageBodySchema.safeParse({ text: "", clientMessageId: "c" }).success).toBe(false);
    expect(ChatMessageBodySchema.safeParse({ text: "이거 뭐야", clientMessageId: "c" }).success).toBe(true);
    expect(ChatMessageBodySchema.safeParse({ text: "", clientMessageId: "c", photoIds: [] }).success).toBe(false);
    expect(ChatMessageBodySchema.safeParse({ text: "x", clientMessageId: "c", photoIds: ["abc"] }).success).toBe(false);
    expect(ChatMessageBodySchema.safeParse({ text: "x", clientMessageId: "c", photoIds: ["------------------------------------"] }).success).toBe(false);
    const five = [1, 2, 3, 4, 5].map((i) => "0190a2b2-0000-7000-8000-00000000000" + String(i));
    expect(CHAT_PHOTO_MAX_PER_MESSAGE).toBe(4);
    expect(ChatMessageBodySchema.safeParse({ text: "x", clientMessageId: "c", photoIds: five }).success).toBe(false);
    expect(ChatMessageBodySchema.safeParse({ text: "x", clientMessageId: "c", photoIds: five.slice(0, 4) }).success).toBe(true);
    expect(ChatMessageBodySchema.safeParse({ text: "x", clientMessageId: "c", photoIds: [ID, ID] }).success).toBe(false);
  });

  it("기록의 사용자 말: photos[]에 url null(지남)이 올 수 있다", () => {
    const view = { id: "p1", w: 1600, h: 1200, url: null };
    expect(ChatPhotoViewSchema.safeParse(view).success).toBe(true);
    const item = { eventId: "e", atMs: 1, event: { type: "user", text: "", photos: [view, { ...view, id: "p2", url: "https://x" }] } };
    expect(ChatHistoryItemSchema.parse(item).event).toMatchObject({ type: "user", photos: [view, { id: "p2", url: "https://x" }] });
    expect(ChatHistoryItemSchema.safeParse({ ...item, event: { type: "user", text: "x", photos: [] } }).success).toBe(false);
  });

  it("쓰기 카드: source는 photo 하나만, 없어도 된다", () => {
    const card = {
      writeId: "w", consentToken: "t", expiresAtMs: 1,
      service: { id: "google-calendar", icon: "calendar", label: "구글 캘린더에 만들기" },
      action: "create_event", say: "x", fields: [], foot: "y",
    };
    expect(WriteCardSchema.safeParse(card).success).toBe(true);
    expect(WriteCardSchema.parse({ ...card, source: "photo" }).source).toBe("photo");
    expect(WriteCardSchema.safeParse({ ...card, source: "mail" }).success).toBe(false);
  });
});
