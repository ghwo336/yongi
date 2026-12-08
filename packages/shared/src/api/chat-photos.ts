import { z } from "zod";

/**
 * 대화 사진 계약 (Y-35, docs/wiki/product/photos.md). 값은 Q-95 ~ Q-97 확인 전의 제안이다 (호재 님이 바꾸면 이 한 곳과 서버 상수를 고친다).
 * 앱이 JPEG 0.85, 긴 변 2048로 다시 저장해 올리고, 서버는 JPEG만 받아 긴 변 1600으로 다시 인코딩하며 메타데이터(위치 정보 포함)를 모두 지운다.
 */
/** 한 번에 보내는 사진 수 (한 메시지). */
export const CHAT_PHOTO_MAX_PER_MESSAGE = 4;
/** 앱이 거절하는 원본 크기 (20MB 넘으면 넣지 않는다). */
export const CHAT_PHOTO_PICK_MAX_BYTES = 20 * 1024 * 1024;
/** 앱이 다시 저장할 때 JPEG 품질과 긴 변. */
export const CHAT_PHOTO_APP_QUALITY = 0.85;
export const CHAT_PHOTO_APP_LONG_EDGE = 2048;
/** 서버가 받는 크기 상한 (이보다 크면 CHAT_PHOTO_TOO_LARGE). */
export const CHAT_PHOTO_UPLOAD_MAX_BYTES = 5 * 1024 * 1024;
/** 서버 사본의 긴 변. */
export const CHAT_PHOTO_SERVER_LONG_EDGE = 1600;
/** 서명된 읽기 주소가 살아 있는 시간. */
export const CHAT_PHOTO_URL_TTL_SEC = 600;

/** `POST /chat/photos` 응답. `url`은 서명된 짧은 주소 (미리 보기 칸에 바로 그린다). */
export const ChatPhotoUploadSchema = z.object({
  photoId: z.string().min(1),
  w: z.number().int().positive(),
  h: z.number().int().positive(),
  url: z.string().min(1),
});
export type ChatPhotoUpload = z.infer<typeof ChatPhotoUploadSchema>;

/** 기록의 사용자 말에 붙는 사진 하나. `url`이 `null`이면 보관 기간이 지나 지워진 사진이다 ("보관 기간이 지난 사진이에요"). */
export const ChatPhotoViewSchema = z.object({
  id: z.string().min(1),
  w: z.number().int().positive(),
  h: z.number().int().positive(),
  url: z.string().min(1).nullable(),
});
export type ChatPhotoView = z.infer<typeof ChatPhotoViewSchema>;

/** `GET /chat/photos/:id` 응답: 주소가 만료됐거나 못 불러왔을 때 새 서명 주소를 받는다. 내 사진이 아니거나 지워졌으면 NOT_FOUND. */
export const ChatPhotoUrlSchema = z.object({ url: z.string().min(1) });
export type ChatPhotoUrl = z.infer<typeof ChatPhotoUrlSchema>;
