import { CHAT_PHOTO_MAX_PER_MESSAGE } from "@yongi/shared";
import { useRouter } from "expo-router";
import { useCallback } from "react";
import { useServices } from "../../../lib/services";
import { usePhotoTrayStore } from "../store/photo-tray-store";

/** 시트가 다 내려간 뒤에 OS 창을 띄운다 (iOS는 내려가는 시트 위에 다른 창을 올리지 못한다) */
const SHEET_CLOSE_MS = 450;

/**
 * 사진 고르기 두 길 (photo-source.md, photo-camera-denied.md). 둘 다 시트를 먼저 닫고 OS 창을 띄운다.
 * 앨범은 OS 사진 고르기(권한 없음), 카메라는 처음이면 OS 권한 창, 꺼져 있으면 PhotoCameraDenied 시트.
 * 시트가 사라진 뒤에도 끝까지 돌도록 컴포넌트 상태를 쓰지 않는다 (서비스와 미리 보기 상태만).
 */
export function usePhotoActions() {
  const router = useRouter();
  const { photos, push } = useServices();

  const later = useCallback(
    (run: () => Promise<void>): void => {
      router.back();
      setTimeout(() => void run().catch(() => undefined), SHEET_CLOSE_MS);
    },
    [router],
  );

  const album = useCallback(
    () =>
      later(async () => {
        const room = CHAT_PHOTO_MAX_PER_MESSAGE - usePhotoTrayStore.getState().items.length;
        if (room <= 0) return;
        const picked = await photos.pick(room);
        const tooLarge = picked.tooLarge ?? 0;
        if (picked.length > 0 || tooLarge > 0) usePhotoTrayStore.getState().add(picked, tooLarge);
      }),
    [photos, later],
  );

  const camera = useCallback(
    () =>
      later(async () => {
        if (usePhotoTrayStore.getState().items.length >= CHAT_PHOTO_MAX_PER_MESSAGE) return;
        const result = await photos.capture();
        if (result.status === "ok") usePhotoTrayStore.getState().add([result.photo]);
        else if (result.status === "tooLarge") usePhotoTrayStore.getState().add([], 1);
        else if (result.status === "denied") router.push("/chat/photo-camera-denied");
      }),
    [photos, later, router],
  );

  /** 설정 열기: 앱 설정 화면 (알림 설정과 같은 `Linking.openSettings`) */
  const openSettings = useCallback(() => {
    router.back();
    void push.openSettings().catch(() => undefined);
  }, [push, router]);

  const close = useCallback(() => router.back(), [router]);

  return { album, camera, openSettings, close };
}
