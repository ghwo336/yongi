import { useCallback, useEffect, useRef } from "react";
import { BackHandler } from "react-native";

/** expo-router 목. 시험 파일 맨 위에서 `jest.mock("expo-router", () => jest.requireActual("../../testing/router").routerMock)` 로 쓴다. */
export const mockRouter = {
  push: jest.fn(),
  navigate: jest.fn(),
  replace: jest.fn(),
  back: jest.fn(),
  canGoBack: jest.fn(() => true),
  canDismiss: jest.fn(() => true),
  dismissAll: jest.fn(),
  /** 시트나 모달 하나 닫기 (대화 메뉴 시트) */
  dismiss: jest.fn(),
};

/** 실제 라우터처럼 화면을 지우는 동작은 막고 있는 화면의 `usePreventRemove`를 거친다 (스스로 닫는 화면이 release 없이 back을 부르면 시험이 잡는다). */
function installRouterBehavior(): void {
  mockRouter.back.mockImplementation(() => void emitRemoveTop("GO_BACK"));
  mockRouter.replace.mockImplementation(() => void emitRemove("REPLACE"));
  mockRouter.dismissAll.mockImplementation(() => void emitRemove("POP_TO_TOP"));
}
installRouterBehavior();

/** usePreventRemove 목: 실제 API(막을지, 막은 동작을 받는 콜백, 막기를 끄는 함수를 돌려줌)와 같은 모양. */
type PreventCallback = (options: { data: { action: { type: string } }; repeat: () => void }) => void;
type Registration = { prevent: boolean; callback?: PreventCallback };
const registrations = new Set<Registration>();

/** 화면이 앞에 있는가 (useFocusEffect 시험용). 기본은 앞. */
export const focus: { focused: boolean; segments: string[] } = { focused: true, segments: ["(tabs)"] };

/** 화면을 지우는 동작(GO_BACK, POP, REPLACE 등)이 오면: 막고 있는 화면에 막은 동작을 알린다. 막혔는지와 이어서 하라는 `repeat` 호출을 돌려준다. */
export function emitRemove(actionType: string): { blocked: boolean; repeat: jest.Mock } {
  const repeat = jest.fn();
  let blocked = false;
  for (const registration of [...registrations]) {
    if (!registration.prevent) continue;
    blocked = true;
    registration.callback?.({ data: { action: { type: actionType } }, repeat });
  }
  return { blocked, repeat };
}

/** `router.back()`: 맨 위 화면(가장 나중에 붙은 것) 하나만 지워진다. 막혀 있으면 막은 동작을 알린다. */
function emitRemoveTop(actionType: string): void {
  const top = [...registrations].pop();
  if (top?.prevent) top.callback?.({ data: { action: { type: actionType } }, repeat: jest.fn() });
}

export const routerMock = {
  useRouter: () => mockRouter,
  router: mockRouter,
  usePreventRemove: (prevent: boolean, callback?: PreventCallback) => {
    const ref = useRef<Registration>({ prevent, callback });
    ref.current.prevent = prevent;
    ref.current.callback = callback;
    useEffect(() => {
      const registration = ref.current;
      registrations.add(registration);
      return () => void registrations.delete(registration);
    }, []);
    return useCallback(() => {
      ref.current.prevent = false;
    }, []);
  },
  useSegments: () => focus.segments,
  useFocusEffect: (effect: () => void | (() => void)) => {
    useEffect(() => (focus.focused ? effect() : undefined), [effect]);
  },
};

export function resetRouter(): void {
  for (const fn of [mockRouter.push, mockRouter.navigate, mockRouter.replace, mockRouter.back, mockRouter.dismissAll, mockRouter.dismiss]) fn.mockReset();
  mockRouter.canGoBack.mockReset();
  mockRouter.canGoBack.mockReturnValue(true);
  mockRouter.canDismiss.mockReset();
  mockRouter.canDismiss.mockReturnValue(true);
  installRouterBehavior();
  registrations.clear();
  focus.focused = true;
  focus.segments = ["(tabs)"];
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
