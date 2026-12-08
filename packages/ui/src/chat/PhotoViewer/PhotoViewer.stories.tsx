import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-native";
import { PHOTO_BEIGE, PHOTO_GREEN, PHOTO_NAVY } from "../../testing/photos";
import { PhotoViewer } from "./PhotoViewer";
import type { PhotoViewerProps } from "./PhotoViewer";

const photo = (fixture: { uri: string; w: number; h: number }, id: string) => ({ id, uri: fixture.uri, w: fixture.w, h: fixture.h });
const three = [photo(PHOTO_BEIGE, "a"), photo(PHOTO_NAVY, "b"), photo(PHOTO_GREEN, "c")];

const meta = {
  title: "chat/PhotoViewer",
  component: PhotoViewer,
  args: {
    photos: three,
    index: 1,
    onIndexChange: () => undefined,
    sentAtLabel: "12월 8일 오후 12:10",
    closeLabel: "닫기",
    counterLabel: (i: number, n: number) => `${i} / ${n}`,
    onClose: () => undefined,
  },
} satisfies Meta<typeof PhotoViewer>;

export default meta;
type Story = StoryObj<typeof meta>;

function Interactive(args: PhotoViewerProps) {
  const [index, setIndex] = useState(args.index);
  return <PhotoViewer {...args} index={index} onIndexChange={setIndex} />;
}

/** 세 장 중 둘째 (옆으로 넘기면 숫자와 점이 따라간다, 두 손가락으로 키우고 두 번 탭하면 2배. 키운 상태와 동작 줄이기는 기기에서 본다) */
export const SecondOfThree: Story = { render: (args) => <Interactive {...args} /> };
/** 한 장 (점과 숫자 없음) */
export const One: Story = { args: { photos: [three[1]!], index: 0 } };
