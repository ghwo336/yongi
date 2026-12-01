import type { Meta, StoryObj } from "@storybook/react-native";
import { OnboardingHero } from "./OnboardingHero";

const meta = {
  title: "onboarding/OnboardingHero",
  component: OnboardingHero,
  args: {
    title: ["말로 시키면", "용이가 다녀와요"],
    desc: ["예약, 주문, 구독까지. 쓸 돈은 내가 정하고", "마루 체인이 그 약속을 지켜요."],
  },
} satisfies Meta<typeof OnboardingHero>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
