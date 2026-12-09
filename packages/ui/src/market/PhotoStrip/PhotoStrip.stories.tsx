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
/** 사진 0장 안내 두 줄 (DR-89, SellDraftNoPhoto) */
export const EmptyWithGuide: Story = { args: { photos: [], addLabel: "사진 넣기, 사진이 없어요", emptyTitle: "사진을 넣어 주세요", emptyHelp: "10장까지, 첫 사진이 대표" } };
/** 대화에서 가져온 사진 (DR-89, SellDraftFromChat): 줄 아래 출처 한 줄 */
export const FromChat: Story = { args: { photos: [photos[0]!, photos[1]!], source: "대화에서 보낸 사진 2장을 넣었어요" } };
/** 첫 사진이 올라가는 중 (DR-89 DevAnswers1209d) */
export const FirstUploading: Story = { args: { photos: [{ url: "https://example.invalid/d.jpg", uploading: true }] } };
/** 첫 사진 올리기 실패 (DR-89) */
export const FirstFailed: Story = { args: { photos: [{ url: "https://example.invalid/d.jpg", failed: true }] } };
/** 올리는 중 (그 칸 PulseDots) */
export const Uploading: Story = { args: { photos: [photos[0]!, { url: "https://example.invalid/d.jpg", uploading: true }] } };
/** 올리기 실패 (빨간 테두리) */
export const Failed: Story = { args: { photos: [photos[0]!, { url: "https://example.invalid/d.jpg", failed: true }] } };
/** 더하기 없음 (구매자 카드) */
export const ReadOnly: Story = { args: { canAdd: false } };
/** 도움말 있음 (이의 시트) */
export const WithHelp: Story = { args: { photos: [], help: "사진이 있으면 판정이 빨라요" } };
