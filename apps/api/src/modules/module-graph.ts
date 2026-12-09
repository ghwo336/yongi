/**
 * 서버 모듈 30개와 의존 (주입받는 모듈). 원본은 위키 `tech/server/structure.md` 모듈 표의 "의존" 칸이고, 이 상수는 그 사본이다.
 * 위키는 새 클론에 없으므로 시험은 위키를 읽지 않고 이 상수와 실제 Nest 주입을 비교한다 (module-graph.spec.ts).
 * 표가 바뀌면 이 상수를 같은 작업에서 고친다. 순서는 표의 순서다.
 * 의존은 한 방향이다: 순환이 없고 순환 참조 우회(Nest의 forward reference)를 쓰지 않는다. 거꾸로 알려야 하면 사건(@nestjs/event-emitter)을 쓴다.
 */
export const MODULE_GRAPH = {
  health: ["chain", "calls", "jobs"],
  auth: ["pouchi", "users", "agents"],
  pouchi: [],
  users: ["identity", "agents"],
  account: ["perms", "errands", "auth", "users", "jobs", "market"],
  identity: ["chain"],
  notifications: ["jobs"],
  jobs: [],
  chain: [],
  payment: ["chain", "pouchi"],
  perms: ["payment", "chain", "users", "calls", "agents", "subscriptions"],
  agents: ["payment", "chain"],
  wallet: ["chain", "errands", "users", "jobs"],
  indexer: ["chain", "errands", "jobs"],
  mocks: ["chain", "jobs"],
  chat: ["agent", "cards", "jobs", "chat-photos", "market"],
  "chat-photos": ["jobs"],
  agent: ["connectors", "errands", "errand-actions", "perms", "users", "calls", "market", "peer", "cards", "subscriptions", "writes", "chat-photos"],
  errands: ["cards"],
  cards: ["consent", "users"],
  "errand-actions": ["errands", "cards", "consent", "payment", "calls", "connectors", "users", "notifications", "jobs", "market", "agents"],
  consent: ["jobs"],
  connectors: ["mocks", "notifications", "jobs"],
  writes: ["connectors", "consent"],
  suggestions: ["connectors", "errand-actions", "notifications", "jobs"],
  subscriptions: ["errand-actions", "notifications", "jobs", "users", "cards", "consent"],
  calls: ["users", "jobs", "errands", "cards", "consent", "chain", "notifications"],
  admin: ["calls", "mocks", "market"],
  market: ["errands", "cards", "users", "chain", "notifications", "jobs", "peer"],
  peer: ["users"],
} as const satisfies Record<string, readonly string[]>;

export type ModuleName = keyof typeof MODULE_GRAPH;
export const MODULE_NAMES = Object.keys(MODULE_GRAPH) as ModuleName[];

/** 모듈 이름 -> Nest 모듈 클래스 이름 (`errand-actions` -> `ErrandActionsModule`). */
export function moduleClassName(name: string): string {
  return (
    name
      .split("-")
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join("") + "Module"
  );
}
