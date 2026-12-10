import type { Meta, StoryObj } from "@storybook/react-native";
import { RateGroup } from "./RateGroup";

const meta = {
  title: "market/RateGroup",
  component: RateGroup,
  args: {
    value: 0,
    question: "별용이와 거래는 어땠어요?",
    hint: "별점은 별용이의 평판에 남아요",
    doneLabel: "내 별점",
    onRate: () => undefined,
    starLabel: (n) => `별 ${n}개`,
  },
} satisfies Meta<typeof RateGroup>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 아직 안 줬다 (정산 패널 아래 묶음, DevAnswers1210 거래 상세 별점) */
export const Empty: Story = {};
/** 끊김이나 보내는 중 (별을 눌러도 알리지 않는다) */
export const Disabled: Story = { args: { disabled: true } };
/** 매긴 뒤 한 줄 (바꿀 수 없다) */
export const Rated4: Story = { args: { value: 4 } };
export const Rated5: Story = { args: { value: 5 } };
