import type { Meta, StoryObj } from "@storybook/react-native";
import { SpeciesCard } from "./SpeciesCard";

const meta = {
  title: "onboarding/SpeciesCard",
  component: SpeciesCard,
  args: { species: "flower", name: "꽃용이", selected: false, onPress: () => undefined },
} satisfies Meta<typeof SpeciesCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 고름 */
export const Selected: Story = { args: { selected: true } };
/** 안 고름 */
export const NotSelected: Story = { args: { species: "forest", name: "숲용이", selected: false } };
/** 표시 있음 (지금 용이, 바꾸기) */
export const WithTag: Story = {
  args: { selected: true, tag: { text: "지금 용이", tone: "accent" } },
};
export const WithMutedTag: Story = {
  args: { species: "water", name: "물용이", tag: { text: "바꾸기", tone: "muted" } },
};
