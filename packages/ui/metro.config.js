/* global module, require, process, __dirname */
const { getDefaultConfig } = require("expo/metro-config");
const { withStorybook } = require("@storybook/react-native/metro/withStorybook");

// Storybook 사용 통계 전송을 끈다 (환경 변수로만 끌 수 있다).
process.env.STORYBOOK_DISABLE_TELEMETRY = "true";

const config = getDefaultConfig(__dirname);

// storybook.requires.ts는 metro가 뜰 때 main.ts의 stories 목록으로 다시 만들어진다.
module.exports = withStorybook(config, {
  enabled: true,
  configPath: `${__dirname}/.rnstorybook`,
});
