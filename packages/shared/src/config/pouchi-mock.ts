/**
 * 파우치 목 구현끼리 맞추는 글 모양. 앱 목(@yongi/pouchi-native/mock)이 만들고 서버 목(POUCHI_ADAPTER=mock)이 받는다.
 * 실제 파우치 값이 아니다. 두 목이 따로 정하면 개발 목 모드에서 로그인과 서명이 서로 맞지 않는다.
 */
export const POUCHI_MOCK_LOGIN_PREFIX = "mock-login:";
export const POUCHI_MOCK_RESULT_PREFIX = "mock-result:";
