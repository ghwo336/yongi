import type { Meta, StoryObj } from "@storybook/react-native";
import { SectionLabel } from "./SectionLabel";

const meta = { title: "base/SectionLabel", component: SectionLabel, args: { text: "오늘" } } satisfies Meta<typeof SectionLabel>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 회색 */
export const Muted: Story = { args: { tone: "muted" } };
/** 검정 600 */
export const InkSemibold: Story = { args: { tone: "ink" } };
