import { useEffect } from "react";
import { BackHandler } from "react-native";

/** expo-router 목. 시험 파일 맨 위에서 `jest.mock("expo-router", () => jest.requireActual("../../testing/router").routerMock)` 로 쓴다. */
export const mockRouter = {
  push: jest.fn(),
  replace: jest.fn(),
  back: jest.fn(),
  canGoBack: jest.fn(() => true),
  canDismiss: jest.fn(() => true),
  dismissAll: jest.fn(),
};

type BeforeRemove = (event: { data: { action: { type: string } }; preventDefault: () => void }) => void;
const beforeRemoveListeners = new Set<BeforeRemove>();

export const mockNavigation = {
  addListener: (name: string, listener: BeforeRemove) => {
    if (name === "beforeRemove") beforeRemoveListeners.add(listener);
    return () => beforeRemoveListeners.delete(listener);
  },
};

/** 화면이 앞에 있는가 (useFocusEffect 시험용). 기본은 앞. */
export const focus = { focused: true };

/** beforeRemove를 일으킨다. 막혔으면(preventDefault) true. */
export function emitBeforeRemove(actionType: string): boolean {
  let prevented = false;
  for (const listener of [...beforeRemoveListeners]) listener({ data: { action: { type: actionType } }, preventDefault: () => (prevented = true) });
  return prevented;
}

export const routerMock = {
  useRouter: () => mockRouter,
  router: mockRouter,
  useNavigation: () => mockNavigation,
  useFocusEffect: (effect: () => void | (() => void)) => {
    useEffect(() => (focus.focused ? effect() : undefined), [effect]);
  },
};

export function resetRouter(): void {
  for (const fn of [mockRouter.push, mockRouter.replace, mockRouter.back, mockRouter.dismissAll]) fn.mockReset();
  mockRouter.canGoBack.mockReset();
  mockRouter.canGoBack.mockReturnValue(true);
  mockRouter.canDismiss.mockReset();
  mockRouter.canDismiss.mockReturnValue(true);
  beforeRemoveListeners.clear();
  focus.focused = true;
  installBackSpy();
}

/** react-native의 BackHandler는 jest에서 눌러 볼 수 없어서 듣는 쪽을 직접 모은다. 나중에 붙은 것이 먼저 받는다 (실제와 같다). */
type BackListener = Parameters<typeof BackHandler.addEventListener>[1];
const backListeners: BackListener[] = [];
let backSpy: jest.SpyInstance | undefined;

function installBackSpy(): void {
  backSpy?.mockRestore();
  backListeners.length = 0;
  backSpy = jest.spyOn(BackHandler, "addEventListener").mockImplementation((_name, listener) => {
    backListeners.push(listener);
    return { remove: () => void backListeners.splice(backListeners.indexOf(listener) >>> 0, 1) };
  });
}

/** 안드로이드 뒤로 버튼을 누른다. */
export function pressAndroidBack(): void {
  for (const listener of [...backListeners].reverse()) if (listener({} as never)) return;
}
