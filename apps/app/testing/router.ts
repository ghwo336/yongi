/** expo-router 목. 시험 파일 맨 위에서 `jest.mock("expo-router", () => jest.requireActual("../../testing/router").routerMock)` 로 쓴다. */
export const mockRouter = {
  push: jest.fn(),
  replace: jest.fn(),
  back: jest.fn(),
  canGoBack: jest.fn(() => true),
};

export const routerMock = {
  useRouter: () => mockRouter,
  router: mockRouter,
};

export function resetRouter(): void {
  mockRouter.push.mockReset();
  mockRouter.replace.mockReset();
  mockRouter.back.mockReset();
  mockRouter.canGoBack.mockReset();
  mockRouter.canGoBack.mockReturnValue(true);
}
