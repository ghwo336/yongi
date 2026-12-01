/* global require */
// 하네스 진입점: 앱 대신 Storybook 화면을 띄운다 (pnpm ui:harness).
const { registerRootComponent } = require("expo");
const StorybookUIRoot = require("../.rnstorybook").default;

registerRootComponent(StorybookUIRoot);
