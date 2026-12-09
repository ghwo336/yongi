import type { Meta, StoryObj } from "@storybook/react-native";
import { FloatingTabBar } from "./FloatingTabBar";

const labels = { chat: "대화", errands: "심부름 내역", peers: "용이끼리", perms: "내 권한", me: "나" };

const meta = {
  title: "base/FloatingTabBar",
  component: FloatingTabBar,
  args: { active: "chat", onSelect: () => undefined, labels },
} satisfies Meta<typeof FloatingTabBar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ChatActive: Story = { args: { active: "chat" } };
export const ErrandsActive: Story = { args: { active: "errands" } };
/** 용이끼리 활성 (DR-88) */
export const PeersActive: Story = { args: { active: "peers" } };
/** 점 있음: 내 확인 필요가 있을 때 용이끼리 칸 오른쪽 위 꽃색 점 */
export const BadgeDot: Story = { args: { active: "chat", badge: "peers", badgeLabel: "용이끼리, 확인할 것 있음" } };
/** 점 있음, 용이끼리 켜짐: 점 테두리가 ink */
export const BadgeDotActive: Story = { args: { active: "peers", badge: "peers", badgeLabel: "용이끼리, 확인할 것 있음" } };
export const PermsActive: Story = { args: { active: "perms" } };
export const MeActive: Story = { args: { active: "me" } };
