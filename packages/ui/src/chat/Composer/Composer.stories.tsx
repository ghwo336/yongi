import type { Meta, StoryObj } from "@storybook/react-native";
import { PHOTO_MENU, PHOTO_NAVY, PHOTO_NOTICE } from "../../testing/photos";
import { PhotoThumb } from "../PhotoThumb";
import { PhotoTray } from "../PhotoTray";
import { Composer } from "./Composer";

const noop = () => undefined;
const attach = { label: "사진 보내기", onPress: noop };
const thumb = (uri: string, n: number, state: "done" | "uploading" | "failed") => (
  <PhotoThumb key={n} uri={uri} state={state} label={`사진 ${n}`} removeLabel="빼기" retryLabel="다시 올리기" onRemove={noop} onRetry={noop} />
);

const meta = {
  title: "chat/Composer",
  component: Composer,
  args: {
    value: "",
    onChange: () => undefined,
    onSubmit: () => undefined,
    placeholder: "꽃용이에게 시키기",
    micLabel: "말로 시키기",
    sendLabel: "보내기",
  },
} satisfies Meta<typeof Composer>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 빈 (마이크) */
export const EmptyWithMic: Story = {};
/** 입력 중 (보내기 버튼) */
export const TypingWithSend: Story = { args: { value: "내일 점심도 늘 먹던 걸로" } };
/** 보내기 막힘 (모양 그대로) */
export const SubmitBlocked: Story = { args: { value: "내일 점심도 늘 먹던 걸로", submitBlocked: true } };

/** 사진 버튼 보통 (DR-86, PhotoAttach 보드) */
export const WithAttach: Story = { args: { attach } };
/** 사진 버튼 비활성 (4장 꽉 참, 끊김: 아이콘 chevron) */
export const AttachDisabled: Story = { args: { attach: { ...attach, disabled: true } } };
/** 키보드 열림 (PhotoAttachKeyboard 보드: 글을 쓰는 중에도 같은 자리) */
export const AttachTyping: Story = { args: { attach, value: "이거 캘린더에 넣어 줘" } };
/** 미리 보기 있음: 세 장 다 올림, 글 있음, 보내기 (PhotoTray 보드) */
export const WithTray: Story = {
  args: {
    attach,
    value: "이거 캘린더에 넣어 줘",
    hasAttachments: true,
    top: (
      <PhotoTray>
        {thumb(PHOTO_NOTICE.uri, 1, "done")}
        {thumb(PHOTO_NAVY.uri, 2, "done")}
        {thumb(PHOTO_MENU.uri, 3, "done")}
      </PhotoTray>
    ),
  },
};
/** 사진만 있어도 보내기 버튼 (글 없음) */
export const PhotoOnly: Story = {
  args: { attach, hasAttachments: true, top: <PhotoTray>{thumb(PHOTO_NOTICE.uri, 1, "done")}</PhotoTray> },
};
/** 보내기 비활성: 올리는 중, 실패 칸, 알림 한 줄 (PhotoTrayUploading 보드) */
export const SendDisabled: Story = {
  args: {
    attach,
    value: "이거 캘린더에 넣어 줘",
    hasAttachments: true,
    sendDisabled: true,
    top: (
      <PhotoTray note="1장을 못 올렸어요. 사진을 눌러 다시 올리거나 빼 주세요.">
        {thumb(PHOTO_NOTICE.uri, 1, "done")}
        {thumb(PHOTO_NAVY.uri, 2, "uploading")}
        {thumb(PHOTO_MENU.uri, 3, "failed")}
      </PhotoTray>
    ),
  },
};

/** 멈추기 (DR-90): 용이가 답을 쓰는 동안 입력이 비어 있으면 마이크 자리가 멈추기 */
export const WithStop: Story = { args: { stop: { label: "멈추기", onPress: noop } } };

/** 상대 물음에 답하는 중 띠 (DR-102, AskSellerQuote 보드): 입력칸 맨 위 회색 34, x로 취소 */
export const WithReplyTo: Story = {
  args: { attach, value: "네, 정품이고 영수증도 있어요", replyTo: { label: "별용이에게 답하는 중", emphasis: "별용이", cancelLabel: "답하기 취소", onCancel: noop } },
};
/** 답하는 중 띠 + 빈 칸 */
export const WithReplyToEmpty: Story = {
  args: { attach, replyTo: { label: "별용이에게 답하는 중", emphasis: "별용이", cancelLabel: "답하기 취소", onCancel: noop } },
};
