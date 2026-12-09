import type { Meta, StoryObj } from "@storybook/react-native";
import { PhotoStrip } from "../../market/PhotoStrip";
import { Divider } from "../../base/Divider";
import { FactNote } from "../../base/FactNote";
import { KvRow } from "../../base/KvRow";
import { ConfirmCard } from "./ConfirmCard";

const noop = () => {};

const lines = (
  <>
    <KvRow label="김밥 2줄" value="7,000원" />
    <KvRow label="어묵" value="2,500원" />
    <Divider />
    <KvRow label="합계" value="9,500원" tone="strong" />
    <FactNote icon="shield" text="주문 서비스 권한 안이에요" />
  </>
);

const meta = {
  title: "errand/ConfirmCard",
  component: ConfirmCard,
  args: {
    say: "늘 먹던 거 9,500원이에용. 이대로 다녀올까용?",
    children: lines,
    primary: { label: "다녀와", onPress: noop },
    secondary: { label: "바꿀래", onPress: noop },
  },
} satisfies Meta<typeof ConfirmCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const TwoButtons: Story = {};
export const OneButton: Story = { args: { secondary: undefined } };
/** 보조 하나만, 넓게 (CallBlocked "알겠어") */
export const OneSecondaryButtonWide: Story = {
  args: { say: "오늘은 전화를 많이 했어용. 내일 다시 해 줄게용.", children: undefined, primary: undefined, secondary: { label: "알겠어", onPress: noop } },
};
/** 용이 말과 흰 판 사이에 사진 줄 (SellDraft, DealBuyer 보드) */
export const WithMedia: Story = {
  args: {
    say: "사진 고마워용. 이대로 올릴까용?",
    media: (
      <PhotoStrip
        photos={[{ url: "https://example.invalid/a.jpg" }, { url: "https://example.invalid/b.jpg" }]}
        canAdd
        addLabel="사진 넣기"
        photoLabel={(n) => `사진 ${n}`}
      />
    ),
  },
};
export const NoWhitePanel: Story = { args: { say: "그만뒀어용.", children: undefined, primary: undefined, secondary: { label: "알겠어", onPress: noop } } };
export const SecondaryFirst: Story = {
  args: { say: "통화 끝났어용! 환불 접수돼 있대용.", order: "secondary-first", primaryKind: "secondary" },
};
export const Busy: Story = { args: { primary: { label: "다녀와", onPress: noop, busy: true }, secondary: { label: "바꿀래", onPress: noop, disabled: true } } };
/** 끊김, 다른 버튼 진행 중 */
export const Disabled: Story = { args: { primary: { label: "다녀와", onPress: noop, disabled: true }, secondary: { label: "바꿀래", onPress: noop, disabled: true } } };
/** 꺼진 주 버튼과 아래 이유 (DR-89 SellDraftNoPhoto) */
export const DisabledWithReason: Story = { args: { primary: { label: "올려 줘", onPress: noop, disabled: true, accessibilityLabel: "올려 줘, 사진을 1장 넣으면 올릴 수 있어요" }, secondary: { label: "고칠래", onPress: noop }, buttonNote: "사진을 1장 넣으면 올릴 수 있어요" } };
export const Used: Story = { args: { life: "used", usedLabel: "다녀와" } };
export const Expired: Story = { args: { life: "expired", expiredLabel: "시간이 지났어요" } };
export const SignCancelNote: Story = { args: { signCancelNote: "파우치에서 취소했어요. 다시 누르면 이어서 해요" } };
export const WithTextButton: Story = { args: { primary: { label: "다녀와", onPress: noop }, secondary: { label: "바꿀래", onPress: noop }, textButton: { label: "옵션 바꾸기", onPress: noop } } };
