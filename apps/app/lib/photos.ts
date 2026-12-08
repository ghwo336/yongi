import { CHAT_PHOTO_APP_LONG_EDGE, CHAT_PHOTO_APP_QUALITY, CHAT_PHOTO_PICK_MAX_BYTES } from "@yongi/shared";
import { File } from "expo-file-system";
import * as ImageManipulator from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";

/** 올릴 사진 하나: 항상 JPEG (서버가 HEIC를 받지 않는다, market.md, photos.md). */
export type PickedPhoto = { uri: string; name: string; type: "image/jpeg" };

/** 앨범에서 고른 사진들. `tooLarge` = 원본이 20MB를 넘어 넣지 않은 장수 (0이거나 없음이면 없다). 배열로 그대로 써도 된다 (중고 사진 호출부). */
export type PickedPhotos = PickedPhoto[] & { tooLarge?: number };

/** 카메라 결과: `denied` = 카메라 권한이 꺼져 있다 (앱이 PhotoCameraDenied 시트로 설정 열기를 보인다), `canceled` = 찍지 않고 닫음. */
export type CaptureResult = { status: "ok"; photo: PickedPhoto } | { status: "canceled" } | { status: "denied" } | { status: "tooLarge" };

/** 기기 사진 고르기와 찍기 (structure.md `lib/`: 플랫폼과 네이티브 모듈은 여기서만). */
export type PhotosAdapter = {
  /**
   * OS 사진 고르기(iOS PHPicker, Android Photo Picker: 사진 보관함 권한을 묻지 않는다)를 띄우고(여러 장) 고른 것을 JPEG로 바꿔 준다.
   * 취소하면 빈 목록. 원본이 20MB를 넘는 것은 넣지 않고 `tooLarge`로 센다.
   */
  pick(limit: number): Promise<PickedPhotos>;
  /** 카메라로 한 장 찍는다. 처음에는 OS 권한 창이 뜨고(우리 화면 없이), 꺼져 있으면 `denied`. */
  capture(): Promise<CaptureResult>;
};

let seq = 0;

/**
 * HEIC, PNG 등 무엇이든 JPEG(품질 0.85)로 다시 저장하고, 긴 변이 2048을 넘으면 줄인다 (Y-35, 앨범과 카메라 둘 다).
 * 서버는 이 저장을 믿지 않는다: 다시 인코딩하고 위치 정보를 포함한 메타데이터를 서버가 지운다.
 * 긴 변은 가로 세로 중 큰 쪽이라 방향 정보와 상관없이 맞는다 (줄이는 쪽만 큰 변으로 고른다).
 */
async function asJpeg(uri: string, width: number | undefined, height: number | undefined): Promise<PickedPhoto> {
  const long = Math.max(width ?? 0, height ?? 0);
  const actions: ImageManipulator.Action[] = long > CHAT_PHOTO_APP_LONG_EDGE && width !== undefined && height !== undefined ? [{ resize: width >= height ? { width: CHAT_PHOTO_APP_LONG_EDGE } : { height: CHAT_PHOTO_APP_LONG_EDGE } }] : [];
  const out = await ImageManipulator.manipulateAsync(uri, actions, { compress: CHAT_PHOTO_APP_QUALITY, format: ImageManipulator.SaveFormat.JPEG });
  seq += 1;
  return { uri: out.uri, name: "photo-" + String(Date.now()) + "-" + String(seq) + ".jpg", type: "image/jpeg" };
}

const tooLarge = (asset: ImagePicker.ImagePickerAsset): boolean => asset.fileSize !== undefined && asset.fileSize > CHAT_PHOTO_PICK_MAX_BYTES;

export const photos: PhotosAdapter = {
  async pick(limit) {
    if (limit <= 0) return Object.assign([] as PickedPhoto[], { tooLarge: 0 });
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsMultipleSelection: true, selectionLimit: limit, quality: 1 });
    if (result.canceled) return Object.assign([] as PickedPhoto[], { tooLarge: 0 });
    const assets = result.assets.slice(0, limit);
    const fits = assets.filter((asset) => !tooLarge(asset));
    const list = await Promise.all(fits.map((asset) => asJpeg(asset.uri, asset.width, asset.height)));
    return Object.assign(list, { tooLarge: assets.length - fits.length });
  },

  async capture() {
    // 권한은 카메라만 묻는다 (앨범은 OS 고르기라 묻지 않는다). 이미 거절했고 다시 물을 수 없으면 바로 denied
    let permission = await ImagePicker.getCameraPermissionsAsync();
    if (!permission.granted && permission.canAskAgain) permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) return { status: "denied" };
    const result = await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 1 });
    const asset = result.canceled ? undefined : result.assets[0];
    if (asset === undefined) return { status: "canceled" };
    if (tooLarge(asset)) return { status: "tooLarge" };
    return { status: "ok", photo: await asJpeg(asset.uri, asset.width, asset.height) };
  },
};

/**
 * 올릴 사진을 FormData 칸으로 만든다 (사진 올리기 둘: 대화, 중고).
 * 앱의 전역 fetch는 Expo 것(expo/fetch)이라 React Native 모양 `{ uri, name, type }` 칸을 읽지 못한다 ("Unsupported FormDataPart implementation").
 * expo-file-system의 File은 Blob 모양(bytes, type, name)이라 그대로 읽힌다.
 */
export function uploadPart(photo: PickedPhoto): Blob {
  return new File(photo.uri) as unknown as Blob;
}
