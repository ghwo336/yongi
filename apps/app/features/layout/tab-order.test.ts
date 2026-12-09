import { sceneIndexOf, TAB_ORDER } from "./tab-order";

describe("탭 자리", () => {
  it("메뉴바 순서는 대화, 심부름, 용이끼리, 권한, 나", () => {
    expect(TAB_ORDER).toEqual(["chat", "errands", "peers", "perms", "me"]);
  });

  it("화면 자리는 라우터 상태 순서가 아니라 주소 이름으로 정한다 (대화가 첫째)", () => {
    // 심부름 탭으로 먼저 열린 앱은 라우터 상태가 [errands, index, ...] 순서일 수 있다
    expect(["errands", "index", "me", "peers", "perms"].map(sceneIndexOf)).toEqual([1, 0, 4, 2, 3]);
  });
});
