import { AppError } from "@yongi/shared";

/**
 * 사진 검사와 위치 정보 지우기 (market.md, privacy.md "매물 사진은 올릴 때 위치 정보(EXIF)를 지운다").
 * JPEG, PNG만 받는다. 머리 글자(매직 바이트)로 종류를 알고, 메타데이터 조각(EXIF, XMP, IPTC, 주석, PNG 텍스트와 시각)을 버리고 나머지 바이트는 그대로 둔다.
 * 긴 변 1600px로 줄이기는 이미지 처리 라이브러리가 필요해 아직 하지 않는다 (HEIC도 같다: 받지 않고 MARKET_PHOTO_INVALID).
 */
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;

export type CleanPhoto = { type: "jpeg" | "png"; contentType: "image/jpeg" | "image/png"; width: number; height: number; bytes: Buffer };

const invalid = (why: string): AppError => new AppError("MARKET_PHOTO_INVALID", why);

export function cleanPhoto(input: Uint8Array): CleanPhoto {
  const bytes = Buffer.from(input);
  if (bytes.length === 0) throw invalid("빈 파일이다");
  if (bytes.length > MAX_PHOTO_BYTES) throw invalid("10MB를 넘는다");
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return cleanJpeg(bytes);
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return cleanPng(bytes);
  throw invalid("JPEG, PNG만 올릴 수 있다");
}

// 크기를 담는 시작 표시(SOF): C0..CF 중 C4(DHT), C8(JPG), CC(DAC) 제외
const isSof = (m: number): boolean => m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc;
// 지키는 응용 조각(APPn)은 JFIF(APP0), Adobe 색 변환(APP14), ICC 색 프로필(APP2의 "ICC_PROFILE")뿐이다.
// EXIF, XMP(APP1), 사진 안 사진(MPF 등 APP2), IPTC(APP13), 제조사 조각(APP3..APP12, APP15)과 주석(COM)은 버린다.
function keepJpegSegment(marker: number, payload: Buffer): boolean {
  if (marker === 0xfe) return false; // 주석
  if (marker === 0xe0 || marker === 0xee) return true; // JFIF, Adobe
  if (marker === 0xe2) return payload.subarray(0, 12).toString("latin1") === "ICC_PROFILE\0";
  if (marker >= 0xe1 && marker <= 0xef) return false;
  return true; // 표, 크기, 재시작 간격 같은 이미지 구조 조각
}

function cleanJpeg(bytes: Buffer): CleanPhoto {
  const out: Buffer[] = [bytes.subarray(0, 2)];
  let pos = 2;
  let width = 0;
  let height = 0;
  for (;;) {
    if (pos + 4 > bytes.length) throw invalid("JPEG가 끊겼다");
    if (bytes[pos] !== 0xff) throw invalid("JPEG 조각이 맞지 않는다");
    let marker = bytes[pos + 1] as number;
    while (marker === 0xff) {
      pos += 1;
      marker = bytes[pos + 1] as number;
    }
    if (marker === 0xd9) throw invalid("이미지 데이터가 없다");
    const length = bytes.readUInt16BE(pos + 2);
    if (length < 2 || pos + 2 + length > bytes.length) throw invalid("JPEG 조각 길이가 맞지 않는다");
    if (marker === 0xda) {
      // 이미지 데이터 시작: 첫 끝 표시(EOI)까지만 둔다. 그 뒤에 붙은 것(사진 안 사진, 덧붙인 데이터)은 버린다.
      if (width === 0) throw invalid("JPEG 크기를 알 수 없다");
      let end = -1;
      for (let k = pos + 2 + length; k + 1 < bytes.length; k += 1) {
        if (bytes[k] === 0xff && bytes[k + 1] === 0xd9) {
          end = k + 2;
          break;
        }
      }
      if (end < 0) throw invalid("JPEG 끝이 없다");
      out.push(bytes.subarray(pos, end));
      break;
    }
    if (isSof(marker)) {
      height = bytes.readUInt16BE(pos + 5);
      width = bytes.readUInt16BE(pos + 7);
    }
    if (keepJpegSegment(marker, bytes.subarray(pos + 4, pos + 2 + length))) out.push(bytes.subarray(pos, pos + 2 + length));
    pos += 2 + length;
  }
  if (width <= 0 || height <= 0) throw invalid("JPEG 크기가 0이다");
  return { type: "jpeg", contentType: "image/jpeg", width, height, bytes: Buffer.concat(out) };
}

// 버리는 PNG 조각: 텍스트, 압축 텍스트, 국제 텍스트, 수정 시각, EXIF
const DROP_PNG = new Set(["tEXt", "zTXt", "iTXt", "tIME", "eXIf"]);

function cleanPng(bytes: Buffer): CleanPhoto {
  const out: Buffer[] = [bytes.subarray(0, 8)];
  let pos = 8;
  let width = 0;
  let height = 0;
  let sawEnd = false;
  while (pos + 12 <= bytes.length) {
    const length = bytes.readUInt32BE(pos);
    const type = bytes.toString("latin1", pos + 4, pos + 8);
    const total = 12 + length;
    if (pos + total > bytes.length) throw invalid("PNG 조각이 끊겼다");
    if (type === "IHDR") {
      if (length < 8) throw invalid("PNG 머리가 맞지 않는다");
      width = bytes.readUInt32BE(pos + 8);
      height = bytes.readUInt32BE(pos + 12);
    }
    if (!DROP_PNG.has(type)) out.push(bytes.subarray(pos, pos + total));
    pos += total;
    if (type === "IEND") {
      sawEnd = true;
      break;
    }
  }
  if (!sawEnd) throw invalid("PNG 끝이 없다");
  if (width <= 0 || height <= 0) throw invalid("PNG 크기가 0이다");
  return { type: "png", contentType: "image/png", width, height, bytes: Buffer.concat(out) };
}
