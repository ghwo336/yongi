import type { Meta, StoryObj } from "@storybook/react-native";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import { WebTopBar } from "./WebTopBar";

/** 보드는 아이폰 안전 영역 위 52. 하네스는 안전 영역이 없어 같은 값을 준다 */
const INSETS = { top: 52, bottom: 34, left: 0, right: 0 };

const meta = {
  title: "web/WebTopBar",
  component: WebTopBar,
  decorators: [
    (Story) => (
      <SafeAreaInsetsContext.Provider value={INSETS}>
        <Story />
      </SafeAreaInsetsContext.Provider>
    ),
  ],
  args: {
    closeLabel: "끝내기",
    host: "shop.test",
    species: "flower",
    helping: "꽃용이가 돕는 중",
    privacy: "비밀번호는 용이에게 가지 않아요",
    onClose: () => undefined,
  },
} satisfies Meta<typeof WebTopBar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
/** 긴 주소는 가운데에서 말줄임 */
export const LongHost: Story = { args: { host: "accounts.very-long-shopping-mall-name.example.co.kr" } };
