import * as ImageManipulator from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";

/** 올릴 사진 하나: 항상 JPEG (서버가 HEIC를 받지 않는다, market.md). */
export type PickedPhoto = { uri: string; name: string; type: "image/jpeg" };

/** 기기 사진 고르기 (structure.md `lib/`: 플랫폼과 네이티브 모듈은 여기서만). */
export type PhotosAdapter = {
  /** OS 사진 고르기를 띄우고(여러 장) 고른 것을 JPEG로 바꿔 준다. 취소하면 빈 목록. */
  pick(limit: number): Promise<PickedPhoto[]>;
};

let seq = 0;

/** HEIC, PNG 등 무엇이든 JPEG로 다시 저장한다 (줄이거나 위치 정보 지우는 일은 서버가 한다). */
async function asJpeg(uri: string): Promise<PickedPhoto> {
  const out = await ImageManipulator.manipulateAsync(uri, [], { compress: 0.92, format: ImageManipulator.SaveFormat.JPEG });
  seq += 1;
  return { uri: out.uri, name: "photo-" + String(Date.now()) + "-" + String(seq) + ".jpg", type: "image/jpeg" };
}

export const photos: PhotosAdapter = {
  async pick(limit) {
    if (limit <= 0) return [];
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsMultipleSelection: true, selectionLimit: limit, quality: 1 });
    if (result.canceled) return [];
    return Promise.all(result.assets.slice(0, limit).map((asset) => asJpeg(asset.uri)));
  },
};
