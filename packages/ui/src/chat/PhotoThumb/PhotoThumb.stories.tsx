import { View } from "react-native";
import type { Meta, StoryObj } from "@storybook/react-native";
import { PHOTO_MENU, PHOTO_NAVY, PHOTO_NOTICE } from "../../testing/photos";
import { PhotoThumb } from "./PhotoThumb";

const noop = () => undefined;

const meta = {
  title: "chat/PhotoThumb",
  component: PhotoThumb,
  args: {
    uri: PHOTO_NOTICE.uri,
    state: "done",
    label: "사진 1",
    removeLabel: "빼기",
    retryLabel: "다시 올리기",
    onRemove: noop,
    onRetry: noop,
  },
  decorators: [
    (Story) => (
      <View style={{ padding: 12 }}>
        <Story />
      </View>
    ),
  ],
} satisfies Meta<typeof PhotoThumb>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 다 올림 (빼기 원을 누르면 0.6) */
export const Done: Story = {};
/** 올리는 중 (흰 0.6 + 점 6x3) */
export const Uploading: Story = { args: { uri: PHOTO_NAVY.uri, state: "uploading", label: "사진 2" } };
/** 실패 (흰 0.72 + refresh + danger 테두리, 칸을 누르면 다시 올림) */
export const Failed: Story = { args: { uri: PHOTO_MENU.uri, state: "failed", label: "사진 3" } };
/** 끊김 (다시 올리기 안 됨, 빼기만 된다) */
export const Offline: Story = { args: { uri: PHOTO_MENU.uri, state: "failed", label: "사진 3", disabled: true } };
/** 세 상태 나란히 (PhotoStates 보드) */
export const AllStates: Story = {
  render: (args) => (
    <View style={{ flexDirection: "row", gap: 18, alignItems: "flex-end", paddingTop: 6 }}>
      <PhotoThumb {...args} uri={PHOTO_NOTICE.uri} state="done" label="사진 1" />
      <PhotoThumb {...args} uri={PHOTO_NAVY.uri} state="uploading" label="사진 2" />
      <PhotoThumb {...args} uri={PHOTO_MENU.uri} state="failed" label="사진 3" />
    </View>
  ),
};
