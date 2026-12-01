import type { Meta, StoryObj } from "@storybook/react-native";
import { TagChip } from "./TagChip";

const meta = { title: "base/TagChip", component: TagChip, args: { label: "정품" } } satisfies Meta<typeof TagChip>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
