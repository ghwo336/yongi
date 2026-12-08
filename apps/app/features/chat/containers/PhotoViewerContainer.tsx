// design: PhotoViewer.dc.html 2026-12-08c
import { formatKstDateTime } from "@yongi/shared";
import { PhotoViewer } from "@yongi/ui";
import { useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useRef, useState } from "react";
import { photos as copy } from "../../../copy/Photos";
import { fill } from "../../../lib/fill";
import { useChatState } from "../hooks/use-chat-state";
import type { ChatItem } from "../store/chat-state";

type MyItem = Extract<ChatItem, { kind: "user" }>;

/**
 * 사진 크게 보기 (photo-viewer.md): 대화 캐시의 그 말에 붙은 사진을 누른 칸부터 보인다. 검정 전체 화면, 닫기, "i / n", 좌우, 키우기, 아래로 쓸어 닫기.
 * 말은 키(보내는 중 `pending:`, 확정되면 eventId)나 clientMessageId로 찾는다 (확정되며 키가 바뀌어도 이어 보인다). 저장, 공유 없음.
 */
export function PhotoViewerContainer({ messageId, index }: { messageId: string; index: number }) {
  const router = useRouter();
  const state = useChatState();
  const found = state?.items.find((item): item is MyItem => item.kind === "user" && (item.key === messageId || item.clientMessageId === messageId));
  const last = useRef(found);
  if (found !== undefined) last.current = found;
  const item = found ?? last.current;
  const photos = (item?.photos ?? []).flatMap((photo) => (photo.url !== null ? [{ id: photo.id, uri: photo.url, w: photo.w, h: photo.h }] : []));
  const [picked, setPicked] = useState(index);
  const current = Math.max(0, Math.min(picked, photos.length - 1));
  if (item === undefined || photos.length === 0) return null;
  return (
    <>
      <StatusBar style="light" />
      <PhotoViewer
        photos={photos}
        index={current}
        onIndexChange={setPicked}
        sentAtLabel={item.atMs !== undefined ? formatKstDateTime(item.atMs) : ""}
        closeLabel={copy.closeLabel}
        counterLabel={(i, n) => fill(copy.counterTemplate, { i: String(i), n: String(n) })}
        onClose={() => router.back()}
      />
    </>
  );
}
