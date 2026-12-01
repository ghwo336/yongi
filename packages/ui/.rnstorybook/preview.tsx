import type { Preview } from "@storybook/react-native";
import { View } from "react-native";
import { color } from "../src/tokens";

const preview: Preview = {
  decorators: [
    (Story) => (
      <View style={{ flex: 1, backgroundColor: color.bg, padding: 16 }}>
        <Story />
      </View>
    ),
  ],
};

export default preview;
