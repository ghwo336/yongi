import type { Meta, StoryObj } from "@storybook/react-native";
import { PhotoStrip } from "./PhotoStrip";

const photos = [{ url: "https://example.invalid/a.jpg" }, { url: "https://example.invalid/b.jpg" }, { url: "https://example.invalid/c.jpg" }];

const meta = {
  title: "market/PhotoStrip",
  component: PhotoStrip,
  args: { photos, canAdd: true, addLabel: "사진 넣기",
    photoLabel: (n, state) => (state === "ready" ? `사진 ${n}` : `사진 ${n}, ${state}`), onAdd: () => undefined, onOpen: () => undefined, onRetry: () => undefined },
} satisfies Meta<typeof PhotoStrip>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithPhotos: Story = {};
/** 사진 없음 (더하기 칸만) */
export const Empty: Story = { args: { photos: [] } };
/** 올리는 중 (그 칸 PulseDots) */
export const Uploading: Story = { args: { photos: [photos[0]!, { url: "https://example.invalid/d.jpg", uploading: true }] } };
/** 올리기 실패 (빨간 테두리) */
export const Failed: Story = { args: { photos: [photos[0]!, { url: "https://example.invalid/d.jpg", failed: true }] } };
/** 더하기 없음 (구매자 카드) */
export const ReadOnly: Story = { args: { canAdd: false } };
/** 도움말 있음 (이의 시트) */
export const WithHelp: Story = { args: { photos: [], help: "사진이 있으면 판정이 빨라요" } };
