import { DevStoryWatcher } from "./DevStoryWatcher";
import { view } from "./storybook.requires";

const Storybook = view.getStorybookUI({});

/** 개발 전용 이야기 바꾸개(DevStoryWatcher)는 __DEV__ 일 때만 놓는다 */
export default function StorybookUIRoot() {
  return (
    <>
      <Storybook />
      {__DEV__ ? <DevStoryWatcher /> : null}
    </>
  );
}
