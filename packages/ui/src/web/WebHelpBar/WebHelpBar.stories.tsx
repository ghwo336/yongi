import type { Meta, StoryObj } from "@storybook/react-native";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import { WebHelpBar } from "./WebHelpBar";

const noop = () => {};

const meta = {
  title: "web/WebHelpBar",
  component: WebHelpBar,
  decorators: [
    (Story) => (
      <SafeAreaInsetsContext.Provider value={{ top: 52, bottom: 34, left: 0, right: 0 }}>
        <Story />
      </SafeAreaInsetsContext.Provider>
    ),
  ],
  args: {
    state: "ask",
    myTaskLabel: "내가 할 일",
    myTask: "로그인하고 주문 목록을 열어 주세요",
    yongiTaskLabel: "꽃용이가 할 일",
    yongiTask: "보여 준 화면에서 배송 상황을 정리해요",
    action: { label: "이 화면 보여 주기", onPress: noop },
  },
} satisfies Meta<typeof WebHelpBar>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 할 일 (WebLogin 보드) */
export const Ask: Story = {};
/** 보내는 중: 버튼 진행 중 */
export const Sending: Story = { args: { action: { label: "이 화면 보여 주기", onPress: noop, busy: true } } };
/** 보낸 뒤 (WebLoginShared 보드) */
export const Shared: Story = {
  args: {
    state: "shared",
    sharedTitle: "이 화면 글만 보냈어요",
    sharedDesc: "비밀번호와 로그인 정보는 보내지 않아요.",
    action: { label: "대화로 돌아가기", onPress: noop },
  },
};
/** 읽을 글 없음: 띠 안 위에 회색 13 한 줄 (ConnectPartStates 보드) */
export const NoText: Story = { args: { note: "이 화면에서 읽을 글이 없어요." } };
/** 비활성(끊김): 보여 주기 버튼이 눌리지 않는다 */
export const Offline: Story = { args: { action: { label: "이 화면 보여 주기", onPress: noop, disabled: true } } };
