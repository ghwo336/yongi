import type { Meta, StoryObj } from "@storybook/react-native";
import { Text } from "react-native";
import { PHOTO_NOTICE } from "../../testing/photos";
import { Bubble } from "../Bubble";
import { PhotoBubble } from "../PhotoBubble";
import { MessageList } from "./MessageList";

type Item = { id: string; from: "me" | "yongi"; text: string };

const make = (count: number): Item[] =>
  Array.from({ length: count }, (_, index) => ({
    id: String(index),
    from: index % 2 === 0 ? "yongi" : "me",
    text: `${index + 1}번째 말`,
  }));

const meta = {
  title: "chat/MessageList",
  component: MessageList<Item>,
  args: {
    items: make(3),
    keyOf: (item) => item.id,
    renderItem: (item) => <Bubble from={item.from} text={item.text} speakerLabel={item.from === "me" ? "나" : "꽃용이"} />,
  },
} satisfies Meta<typeof MessageList<Item>>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 비었음 */
export const Empty: Story = { args: { items: [] } };
/** 짧음 */
export const Short: Story = { args: { items: make(3) } };
/** 김 (스크롤) */
export const Long: Story = { args: { items: make(40) } };
/** 카드와 말풍선 섞기 */
export const Mixed: Story = {
  args: {
    items: make(4),
    renderItem: (item) => (item.id === "1" ? <Text>카드 자리</Text> : <Bubble from={item.from} text={item.text} speakerLabel="꽃용이" />),
  },
};

type PhotoItem = { id: string; message: string; kind: "photo" | "text" | "yongi"; text?: string };
const photoItems: PhotoItem[] = [
  { id: "wait", message: "y", kind: "yongi", text: "공지 캡처 보니 12월 12일 금요일 저녁 7시예용." },
  { id: "text", message: "m", kind: "text", text: "이거 캘린더에 넣어 줘" },
  { id: "photo", message: "m", kind: "photo" },
  { id: "first", message: "x", kind: "yongi", text: "다음 주는 화요일 치과가 있어용." },
];
/** 같은 메시지의 사진과 글은 사이 4, 다른 항목은 16 (PhotoSent 보드, DR-86) */
export const PhotoAndText: Story = {
  args: {
    items: make(0),
  },
  render: () => (
    <MessageList<PhotoItem>
      items={photoItems}
      keyOf={(item) => item.id}
      sameMessage={(a, b) => a.message === b.message}
      renderItem={(item) =>
        item.kind === "photo" ? (
          <PhotoBubble
            photos={[{ id: "a", uri: PHOTO_NOTICE.uri, w: PHOTO_NOTICE.w, h: PHOTO_NOTICE.h }]}
            label="사진 1장, 크게 보기"
            expiredLabel="보관 기간이 지난 사진이에요"
            failLabel="못 불러왔어요"
            retryLabel="다시 불러오기"
            onOpen={() => undefined}
            onRetry={() => undefined}
          />
        ) : (
          <Bubble from={item.kind === "text" ? "me" : "yongi"} text={item.text ?? ""} speakerLabel={item.kind === "text" ? "나" : "꽃용이"} />
        )
      }
    />
  ),
};
