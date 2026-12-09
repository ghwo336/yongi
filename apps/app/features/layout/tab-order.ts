/** 메뉴바와 좌우 밀기 틀이 함께 쓰는 탭 순서 (대화가 첫째). 주소 이름(route)은 Expo Router 파일 이름이다. */
export const ROUTE_OF = { chat: "index", errands: "errands", peers: "peers", perms: "perms", me: "me" } as const;
export const HREF_OF = { chat: "/", errands: "/errands", peers: "/peers", perms: "/perms", me: "/me" } as const;
export type TabKey = keyof typeof ROUTE_OF;
export const TAB_ORDER = Object.keys(ROUTE_OF) as TabKey[];

export const tabOfRoute = (route: string | undefined): TabKey => TAB_ORDER.find((tab) => ROUTE_OF[tab] === (route ?? "index")) ?? "chat";

/**
 * 밀기 틀에서 화면이 놓일 자리. 라우터 상태의 routes 순서를 쓰지 않는다:
 * 그 순서는 처음 연 탭부터 쌓일 수 있어(다른 탭으로 열린 앱) 메뉴바 순서와 어긋난다.
 */
export const sceneIndexOf = (route: string): number => TAB_ORDER.indexOf(tabOfRoute(route));
