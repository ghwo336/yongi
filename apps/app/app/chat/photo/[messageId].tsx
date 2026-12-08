// design: PhotoViewer.dc.html 2026-12-08c
import { useLocalSearchParams } from "expo-router";
import { PhotoViewerContainer } from "../../../features/chat/containers/PhotoViewerContainer";

/** 사진 크게 보기 (fullScreenModal, 상태 표시줄 흰 글). 조립만. */
export default function PhotoViewerRoute() {
  const { messageId, index } = useLocalSearchParams<{ messageId: string; index?: string }>();
  return <PhotoViewerContainer messageId={messageId} index={Number(index ?? "0")} />;
}
