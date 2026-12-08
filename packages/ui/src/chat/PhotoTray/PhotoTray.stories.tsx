import type { Meta, StoryObj } from "@storybook/react-native";
import { PHOTO_BEIGE, PHOTO_GREEN, PHOTO_MENU, PHOTO_NAVY, PHOTO_NOTICE } from "../../testing/photos";
import { PhotoThumb } from "../PhotoThumb";
import { PhotoTray } from "./PhotoTray";

const noop = () => undefined;
const thumb = (uri: string, n: number, state: "done" | "uploading" | "failed" = "done") => (
  <PhotoThumb key={n} uri={uri} state={state} label={`사진 ${n}`} removeLabel="빼기" retryLabel="다시 올리기" onRemove={noop} onRetry={noop} />
);

const meta = {
  title: "chat/PhotoTray",
  component: PhotoTray,
  args: { children: [thumb(PHOTO_NOTICE.uri, 1)] },
} satisfies Meta<typeof PhotoTray>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 한 장 */
export const One: Story = {};
/** 네 장 (64 x 4 + 10 x 3 = 286) */
export const Four: Story = { args: { children: [thumb(PHOTO_BEIGE.uri, 1), thumb(PHOTO_NAVY.uri, 2), thumb(PHOTO_GREEN.uri, 3), thumb(PHOTO_MENU.uri, 4)] } };
/** 알림 한 줄 (실패) */
export const NoteFailed: Story = {
  args: {
    children: [thumb(PHOTO_NOTICE.uri, 1), thumb(PHOTO_NAVY.uri, 2, "uploading"), thumb(PHOTO_MENU.uri, 3, "failed")],
    note: "1장을 못 올렸어요. 사진을 눌러 다시 올리거나 빼 주세요.",
  },
};
/** 알림 한 줄 (크기) */
export const NoteSize: Story = { args: { note: "20MB가 넘는 사진은 보낼 수 없어요." } };
/** 알림 한 줄 (장수) */
export const NoteCount: Story = {
  args: {
    children: [thumb(PHOTO_BEIGE.uri, 1), thumb(PHOTO_NAVY.uri, 2), thumb(PHOTO_GREEN.uri, 3), thumb(PHOTO_MENU.uri, 4)],
    note: "한 번에 4장까지예요. 앞의 4장만 넣었어요.",
  },
};
