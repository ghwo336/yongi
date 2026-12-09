import type { ActivityKind } from "@yongi/shared";

/**
 * 도구가 일하는 동안 앱에 보이는 "지금 하는 일" (DR-90, `DECISIONS.md` 2절). 앱이 kind마다 글과 아이콘을 고른다: 모델이 쓴 글은 앱에 가지 않는다.
 * 새 도구를 더하면 이 표에 한 줄 (모르는 이름은 `thinking`). `web_search`, `note_*`는 도구가 생길 때를 위해 미리 적어 둔다 (지금 허용 목록에는 없다).
 * 웹 찾기는 진행 카드가 이미 뜨면 보내지 않는다 (카드가 보여 준다): 그 도구를 더할 때 `emitsCard` 쪽에서 건너뛴다.
 */
const KIND_OF_TOOL: Readonly<Record<string, ActivityKind>> = {
  note_open: "notes",
  note_search: "notes",
  web_search: "web",
  search_services: "search",
  get_offer: "check",
  draft_errand: "check",
  read_calendar: "calendar",
};

export function activityOfTool(name: string): ActivityKind {
  return KIND_OF_TOOL[name] ?? "thinking";
}
