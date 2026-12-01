import type { Meta, StoryObj } from "@storybook/react-native";
import { StatusTag } from "./StatusTag";

const meta = { title: "base/StatusTag", component: StatusTag, args: { label: "다녀옴", tone: "muted" } } satisfies Meta<typeof StatusTag>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 회색 (다녀옴) */
export const Muted: Story = { args: { label: "다녀옴", tone: "muted" } };
/** 빨강 (못 감) */
export const Danger: Story = { args: { label: "못 감", tone: "danger" } };
/** 꽃색 (하는 중) */
export const Accent: Story = { args: { label: "하는 중", tone: "accent" } };
