import type { Meta, StoryObj } from "@storybook/react-native";
import { PHOTO_BEIGE, PHOTO_GREEN, PHOTO_MENU, PHOTO_NAVY, PHOTO_NOTICE } from "../../testing/photos";
import { PhotoBubble } from "./PhotoBubble";

const p = (fixture: { uri: string; w: number; h: number }, id: string) => ({ id, uri: fixture.uri as string | null, w: fixture.w, h: fixture.h });

const meta = {
  title: "chat/PhotoBubble",
  component: PhotoBubble,
  args: {
    photos: [p(PHOTO_NOTICE, "a")],
    label: "사진 1장, 크게 보기",
    expiredLabel: "보관 기간이 지난 사진이에요",
    failLabel: "못 불러왔어요",
    retryLabel: "다시 불러오기",
    onOpen: () => undefined,
    onRetry: () => undefined,
  },
} satisfies Meta<typeof PhotoBubble>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 한 장 세로 (누르면 0.6) */
export const OnePortrait: Story = {};
/** 한 장 가로 */
export const OneLandscape: Story = { args: { photos: [{ id: "a", uri: PHOTO_NAVY.uri, w: 1600, h: 1200 }] } };
/** 두 장 */
export const Two: Story = { args: { photos: [p(PHOTO_BEIGE, "a"), p(PHOTO_NAVY, "b")], label: "사진 2장, 크게 보기" } };
/** 세 장 */
export const Three: Story = { args: { photos: [p(PHOTO_BEIGE, "a"), p(PHOTO_NAVY, "b"), p(PHOTO_GREEN, "c")], label: "사진 3장, 크게 보기" } };
/** 네 장 */
export const Four: Story = {
  args: { photos: [p(PHOTO_BEIGE, "a"), p(PHOTO_NAVY, "b"), p(PHOTO_GREEN, "c"), p(PHOTO_MENU, "d")], label: "사진 4장, 크게 보기" },
};
/** 보관 기간 지남 (uri null, 누름 없음) */
export const Expired: Story = { args: { photos: [{ id: "a", uri: null, w: 900, h: 1200 }] } };
/** 못 불러옴 (주소가 열리지 않아 이미지 오류, 다시 불러오기를 눌러야 다시 받는다) */
export const LoadFailed: Story = { args: { photos: [{ id: "a", uri: "http://127.0.0.1:9/none.jpg", w: 900, h: 1200 }] } };
/** 불러오는 중 (회색 칸, 점 없음: 응답 없는 주소) */
export const Loading: Story = { args: { photos: [{ id: "a", uri: "http://10.255.255.1/slow.jpg", w: 900, h: 1200 }] } };
