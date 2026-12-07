/**
 * 키보드가 열렸을 때 대화 화면 값 (ChatKeyboard, ChatKeyboardEmpty 보드, DR-34, DR-62).
 * 입력창 줄은 키보드 바로 위에 붙고(위 4, 입력창 52, 아래 8), 그 위 24는 흰색으로 흐린다.
 * 마지막 말풍선은 입력창 줄에서 8 위에 앉는다.
 */
export const DOCK_PAD_TOP = 4;
export const DOCK_PAD_BOTTOM = 8;
export const COMPOSER_HEIGHT = 52;
export const DOCK_HEIGHT = DOCK_PAD_TOP + COMPOSER_HEIGHT + DOCK_PAD_BOTTOM;
export const OPEN_FADE = 24;
export const OPEN_LIST_GAP = 8;
/**
 * MessageList(packages/ui)가 목록 아래에 두는 빈 자리 170 (떠 있는 입력창과 메뉴바 자리). 부품이 값을 내보내거나 props로 받기 전까지 같은 값을 여기에 둔다.
 * 부품 변경 요청: `bottomInset` prop. 생기면 ChatThreadContainer의 가림막을 지우고 OPEN_LIST_GAP을 넘긴다.
 */
export const LIST_PART_BOTTOM_PAD = 170;
