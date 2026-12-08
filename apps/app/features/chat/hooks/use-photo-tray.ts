import { API_ROUTES, AppError } from "@yongi/shared";
import { useEffect, useRef } from "react";
import { useServices } from "../../../lib/services";
import { useOnline } from "../../net/use-online";
import { usePhotoTrayStore } from "../store/photo-tray-store";
import type { TrayItem } from "../store/photo-tray-store";

/** 동시에 올리는 장수 (photo-tray.md) */
const MAX_PARALLEL = 2;
/** 한 장 올리기 시간 제한 (photo-tray-uploading.md: 시간 초과 30초) */
const UPLOAD_TIMEOUT_MS = 30_000;

/**
 * 미리 보기 칸의 올리기를 돌린다 (`POST /chat/photos`, 하나씩 동시에 2장까지). ComposerContainer가 한 번만 부른다.
 * 고르면 바로 올리기 시작하고, 칸마다 done(photoId) 또는 failed. 자동으로 다시 올리지 않는다 (실패한 칸을 사람이 누르면 retry로 다시 줄에 선다).
 * 끊김이면 기다리거나 올리는 중인 칸은 실패로 바꾼다 (다시 올리기는 안 되고 빼기만 된다). 빼면 그 칸의 올리기를 끊는다.
 * 화면이 사라지면 미리 보기는 비운다 (저장하지 않는다).
 */
export function usePhotoUploader(): void {
  const { api } = useServices();
  const online = useOnline();
  const items = usePhotoTrayStore((store) => store.items);
  const running = useRef(new Map<number, AbortController>());
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  /** 올리기를 끊고 시간 제한도 거둔다 */
  const stop = (key: number): void => {
    running.current.get(key)?.abort();
    running.current.delete(key);
    clearTimeout(timers.current.get(key));
    timers.current.delete(key);
  };

  useEffect(() => {
    const open = running.current;
    return () => {
      for (const key of [...open.keys()]) stop(key);
      usePhotoTrayStore.getState().clear();
    };
  }, []);

  useEffect(() => {
    const { patch } = usePhotoTrayStore.getState();
    const alive = new Set(items.map((item) => item.key));
    // 뺀 칸의 올리기는 끊는다
    for (const key of [...running.current.keys()]) {
      if (!alive.has(key)) stop(key);
    }
    if (!online) {
      for (const item of items) {
        if (item.state !== "queued" && item.state !== "uploading") continue;
        stop(item.key);
        patch(item.key, { state: "failed", failure: "other" });
      }
      return;
    }
    let free = MAX_PARALLEL - items.filter((item) => item.state === "uploading").length;
    for (const item of items) {
      if (free <= 0) break;
      if (item.state !== "queued" || running.current.has(item.key)) continue;
      free -= 1;
      patch(item.key, { state: "uploading" });
      void upload(item);
    }
  }, [items, online]);

  async function upload(item: TrayItem): Promise<void> {
    const controller = new AbortController();
    running.current.set(item.key, controller);
    timers.current.set(item.key, setTimeout(() => controller.abort(), UPLOAD_TIMEOUT_MS));
    const { patch } = usePhotoTrayStore.getState();
    try {
      const form = new FormData();
      // React Native의 파일 칸 모양 ({ uri, name, type })
      form.append("file", { uri: item.file.uri, name: item.file.name, type: item.file.type } as unknown as Blob);
      const reply = await api.call(API_ROUTES.chatPhotos, { formData: form, signal: controller.signal });
      if (running.current.get(item.key) === controller) patch(item.key, { state: "done", photoId: reply.photoId, w: reply.w, h: reply.h });
    } catch (error) {
      // 뺐거나 끊김으로 이미 정리된 칸은 건드리지 않는다
      if (running.current.get(item.key) !== controller) return;
      patch(item.key, { state: "failed", failure: error instanceof AppError && error.code === "CHAT_PHOTO_LIMIT" ? "limit" : "other" });
    } finally {
      if (running.current.get(item.key) === controller) stop(item.key);
    }
  }
}
