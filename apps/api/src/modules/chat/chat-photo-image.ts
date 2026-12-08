import { AppError, CHAT_PHOTO_SERVER_LONG_EDGE, CHAT_PHOTO_UPLOAD_MAX_BYTES } from "@yongi/shared";
import Jimp from "jimp-compact";
import { cleanPhoto } from "../market/photo-image";

/**
 * 대화 사진을 받아 서버 사본 하나로 만든다 (Y-35, product/photos.md, safety/privacy.md).
 * 중고 사진(market/photo-image)은 메타데이터 조각만 떼고 바이트를 그대로 두지만, 대화 사진은 다시 인코딩해 픽셀만 남긴다:
 * JPEG만 받고, 크기를 머리에서 먼저 읽어 터무니없이 큰 그림은 풀지 않고 거절하고, 풀어서(EXIF 방향은 이때 반영된다) 긴 변 1600 안으로 줄여 JPEG로 다시 쓴다.
 * 다시 쓴 결과에도 메타데이터 조각 걸러내기를 한 번 더 건다 (EXIF, XMP, IPTC, 주석이 있을 수 없어야 한다). 원본은 어디에도 두지 않는다.
 * 순수 JS 라이브러리(jimp-compact)라 이 안에서 CPU를 쓴다: 올리기 속도 제한(시간당 30장)이 앞에서 막는다.
 */
/** 다시 쓰는 JPEG 품질 (서버 사본). */
export const CHAT_PHOTO_SERVER_QUALITY = 85;
/** 풀기 전 머리에서 읽은 가로 x 세로가 이 화소를 넘으면 거절한다 (5MB 안의 아주 큰 그림이 메모리를 먹지 않게). 앱은 긴 변 2048로 줄여 올리니 2048x2048(약 4.2백만)이 상한이고, 그 위는 앱을 거치지 않은 요청이다. */
export const CHAT_PHOTO_MAX_PIXELS = 4_500_000;

export type ChatPhotoImage = { bytes: Buffer; w: number; h: number; contentType: "image/jpeg" };

/**
 * EXIF 방향 값 (1~8, 없거나 못 읽으면 1). 지울 메타데이터지만 그림이 눕지 않게 먼저 읽어 반영한다.
 * 쓰는 라이브러리(jimp-compact 0.16.1)는 안에 든 EXIF 해석기가 깨져 있어 (번들 오류: 방향을 읽지 못하고 조용히 넘어간다) 직접 읽는다.
 */
export function exifOrientation(jpeg: Buffer): number {
  let pos = 2;
  while (pos + 4 <= jpeg.length && jpeg[pos] === 0xff) {
    const marker = jpeg[pos + 1] as number;
    if (marker === 0xda || marker === 0xd9) break;
    const length = jpeg.readUInt16BE(pos + 2);
    if (marker === 0xe1 && jpeg.toString("latin1", pos + 4, pos + 10) === "Exif\0\0") {
      const tiff = jpeg.subarray(pos + 10, pos + 2 + length);
      const big = tiff.toString("latin1", 0, 2) === "MM";
      if (!big && tiff.toString("latin1", 0, 2) !== "II") return 1;
      const u16 = (o: number): number => (o + 2 <= tiff.length ? (big ? tiff.readUInt16BE(o) : tiff.readUInt16LE(o)) : 0);
      const u32 = (o: number): number => (o + 4 <= tiff.length ? (big ? tiff.readUInt32BE(o) : tiff.readUInt32LE(o)) : 0);
      if (u16(2) !== 42) return 1;
      const ifd = u32(4);
      const count = u16(ifd);
      for (let i = 0; i < count && i < 64; i += 1) {
        const entry = ifd + 2 + i * 12;
        if (u16(entry) === 0x0112 && u16(entry + 2) === 3) {
          const value = u16(entry + 8);
          return value >= 1 && value <= 8 ? value : 1;
        }
      }
      return 1;
    }
    pos += 2 + length;
  }
  return 1;
}

/** 방향 1~8을 픽셀 자리 바꿈으로 반영한다 (돌리기 함수는 가장자리가 번지고 크기가 어긋나서 쓰지 않는다). 5~8은 가로 세로가 바뀐다. */
function applyOrientation(bitmap: { width: number; height: number; data: Buffer }, orientation: number): void {
  if (orientation === 1) return;
  const { width: w, height: h, data } = bitmap;
  const swap = orientation >= 5;
  const ow = swap ? h : w;
  const oh = swap ? w : h;
  const out = Buffer.alloc(ow * oh * 4);
  // 화소 하나(4바이트)를 한 번에 옮긴다 (Buffer.alloc은 4바이트 정렬이라 Uint32Array로 볼 수 있다)
  let aligned = data;
  if (data.byteOffset % 4 !== 0) {
    aligned = Buffer.alloc(data.length); // 정렬이 안 맞으면 복사
    data.copy(aligned);
  }
  const src32 = new Uint32Array(aligned.buffer, aligned.byteOffset, w * h);
  const dst32 = new Uint32Array(out.buffer, out.byteOffset, ow * oh);
  for (let dy = 0; dy < oh; dy += 1) {
    for (let dx = 0; dx < ow; dx += 1) {
      let sx: number;
      let sy: number;
      switch (orientation) {
        case 2: sx = w - 1 - dx; sy = dy; break;
        case 3: sx = w - 1 - dx; sy = h - 1 - dy; break;
        case 4: sx = dx; sy = h - 1 - dy; break;
        case 5: sx = dy; sy = dx; break;
        case 6: sx = dy; sy = h - 1 - dx; break;
        case 7: sx = w - 1 - dy; sy = h - 1 - dx; break;
        default: sx = w - 1 - dy; sy = dx; break; // 8
      }
      dst32[dy * ow + dx] = src32[sy * w + sx] as number;
    }
  }
  bitmap.data = out;
  bitmap.width = ow;
  bitmap.height = oh;
}

const invalid = (why: string): AppError => new AppError("CHAT_PHOTO_INVALID", why);

export async function reencodeChatPhoto(input: Uint8Array): Promise<ChatPhotoImage> {
  const encoded = await renderChatPhoto(input);
  // 한 번 더: 메타데이터 조각이 하나도 남지 않게 (방어선. 위에서 이미 EXIF 버퍼와 주석을 비웠다)
  const clean = cleanPhoto(encoded);
  return { bytes: clean.bytes, w: clean.width, h: clean.height, contentType: "image/jpeg" };
}

/**
 * 검사, 풀기, 방향 반영, 줄이기, 다시 쓰기까지 (메타데이터 걸러내기 한 번 더 하기 전의 중간 결과). 시험이 중간 결과에 위치 정보가 없음을 직접 본다.
 * 쓰는 라이브러리(jpeg-js)는 풀 때 원본 EXIF를 비트맵에 쥐고(`exifBuffer`, GPS와 EXIF 미리 보기 그림 포함) 다시 쓸 때 그대로 적고, 주석도 쥔다.
 * 그래서 인코딩 전에 둘 다 비운다.
 */
export async function renderChatPhoto(input: Uint8Array): Promise<Buffer> {
  const bytes = Buffer.from(input);
  if (bytes.length === 0) throw invalid("빈 파일이다");
  if (bytes.length > CHAT_PHOTO_UPLOAD_MAX_BYTES) throw new AppError("CHAT_PHOTO_TOO_LARGE", "5MB를 넘는다");
  if (!(bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)) throw invalid("JPEG만 올릴 수 있다");
  // 머리 검사(조각 구조와 크기). 중고 사진 검사기를 그대로 쓰고 그 오류 코드만 이쪽 것으로 바꾼다
  let head: { width: number; height: number };
  try {
    head = cleanPhoto(bytes);
  } catch (e) {
    throw invalid(e instanceof AppError ? e.message : "JPEG를 읽을 수 없다");
  }
  if (head.width * head.height > CHAT_PHOTO_MAX_PIXELS) throw invalid("그림이 너무 크다");
  let image: Awaited<ReturnType<typeof Jimp.read>>;
  try {
    image = await Jimp.read(bytes);
  } catch {
    throw invalid("JPEG를 풀 수 없다");
  }
  // EXIF 방향을 그림에 반영한다 (해석기가 이미 반영했으면 건너뛴다)
  const parsedBy = (image as unknown as { _exif?: { tags?: { Orientation?: number } } | null })._exif;
  if (parsedBy?.tags?.Orientation === undefined) applyOrientation(image.bitmap, exifOrientation(bytes));
  // 긴 변이 1600보다 길 때만 줄인다 (작은 그림을 키우지 않는다). EXIF 방향은 풀 때 이미 반영돼 가로 세로가 바뀌어 있을 수 있다
  if (Math.max(image.bitmap.width, image.bitmap.height) > CHAT_PHOTO_SERVER_LONG_EDGE) image.scaleToFit(CHAT_PHOTO_SERVER_LONG_EDGE, CHAT_PHOTO_SERVER_LONG_EDGE);
  const carried = image.bitmap as { exifBuffer?: unknown; comments?: unknown };
  delete carried.exifBuffer;
  delete carried.comments;
  return image.quality(CHAT_PHOTO_SERVER_QUALITY).getBufferAsync(Jimp.MIME_JPEG);
}
