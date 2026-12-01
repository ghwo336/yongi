import type { StorybookConfig } from "@storybook/react-native";

/** 부품 하네스: 부품 문서의 "상태"를 스토리로 전부 본다 (docs/wiki/tech/app/ui/_index.md). */
const main: StorybookConfig = {
  stories: ["../src/**/*.stories.tsx"],
};

export default main;
