import type { Meta, StoryObj } from "@storybook/react-native";
import { VerifiedMark } from "./VerifiedMark";

const meta = { title: "market/VerifiedMark", component: VerifiedMark, args: { label: "본인 인증됨" } } satisfies Meta<typeof VerifiedMark>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
