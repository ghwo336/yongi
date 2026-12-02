import { useRef, useState } from "react";
import type { PickedPhoto } from "../../../lib/photos";
import { useServices } from "../../../lib/services";
import { useUploadPhoto } from "./use-market";

/** 사진은 10장까지 (market.md). */
export const MAX_PHOTOS = 10;

export type PhotoUpload = { key: number; uri: string; state: "uploading" | "failed" | "ready"; id?: string; url?: string };

/**
 * 사진 올리기 상태 (매물 초안 카드, 이의 시트가 같이 쓴다): OS 사진 고르기(JPEG로 바뀜) → 장마다 `POST /market/photos`.
 * 올리는 중인 칸은 그 칸만, 실패한 칸은 다시 누르면 다시 올린다. 자동 재시도 없음.
 */
export function usePhotoUploads() {
  const { photos } = useServices();
  const upload = useUploadPhoto();
  const [items, setItems] = useState<PhotoUpload[]>([]);
  const seq = useRef(0);
  const files = useRef(new Map<number, PickedPhoto>()).current;

  const send = async (key: number, file: PickedPhoto): Promise<void> => {
    setItems((before) => before.map((entry) => (entry.key === key ? { ...entry, state: "uploading" } : entry)));
    try {
      const ref = await upload.mutateAsync(file);
      setItems((before) => before.map((entry) => (entry.key === key ? { ...entry, state: "ready", id: ref.id, url: ref.url } : entry)));
    } catch {
      setItems((before) => before.map((entry) => (entry.key === key ? { ...entry, state: "failed" } : entry)));
    }
  };

  return {
    items,
    uploading: items.some((entry) => entry.state === "uploading"),
    readyIds: items.flatMap((entry) => (entry.id !== undefined ? [entry.id] : [])),
    /** 더 고를 수 있는 만큼 고르고(`already` = 이미 있는 장수) 올린다 */
    add: async (already: number): Promise<void> => {
      const picked = await photos.pick(MAX_PHOTOS - already - items.length);
      for (const file of picked) {
        seq.current += 1;
        const key = seq.current;
        files.set(key, file);
        setItems((before) => [...before, { key, uri: file.uri, state: "uploading" }]);
        void send(key, file);
      }
    },
    retry: (index: number): void => {
      const entry = items[index];
      const file = entry ? files.get(entry.key) : undefined;
      if (entry && file && entry.state === "failed") void send(entry.key, file);
    },
  };
}
