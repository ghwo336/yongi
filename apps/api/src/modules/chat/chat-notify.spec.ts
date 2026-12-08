import type { Address, ChatEvent } from "@yongi/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb } from "../../../test/db";
import type { TestDb } from "../../../test/db";
import { insertUser } from "../../../test/fixtures";
import { startApp } from "../../../test/harness";
import type { TestApp } from "../../../test/harness";
import { authUser, fakeSessionModule } from "../../../test/session";
import { waitFor } from "../../../test/wait";
import { DbModule } from "../../db/db.module";
import { CHAT_NOTIFY_CHANNEL } from "./chat-notify";
import { ChatStreamHub } from "./chat-stream.hub";
import { ChatModule } from "./chat.module";
import { ChatRepository } from "./chat.repository";
import { ChatService } from "./chat.service";

// verify-allow: R10 시험용 가짜 주소 (체인 값 아님)
const WALLET = "0x00000000000000000000000000000000000000b2" as Address;
const say = (text: string): ChatEvent => ({ type: "say", messageId: "m-" + text, text });

/** 작업자 프로세스가 저장한 사건이 api 프로세스의 스트림 연결에 닿는다 (Postgres LISTEN/NOTIFY). 앱 인스턴스 둘이 같은 DB를 본다. */
describe("chat 다른 프로세스 사건 (LISTEN/NOTIFY, 실제 Postgres)", () => {
  let t: TestDb;
  let api: TestApp;
  let worker: TestApp;
  let me: string;
  let other: string;

  beforeAll(async () => {
    t = await createTestDb();
    me = await insertUser(t.db);
    other = await insertUser(t.db);
    const boot = (): Promise<TestApp> => startApp({ imports: [DbModule, fakeSessionModule({ tok: authUser(me, WALLET) }), ChatModule], config: { databaseUrl: t.url } });
    api = await boot();
    worker = await boot();
  });
  afterAll(async () => {
    await api.close();
    await worker.close();
    await t.drop();
  });

  const listen = (app: TestApp, userId: string): { got: Array<{ eventId: string; event: ChatEvent }>; off: () => void } => {
    const got: Array<{ eventId: string; event: ChatEvent }> = [];
    const off = app.app.get(ChatStreamHub).subscribe(userId, { send: (item) => got.push(item), close: () => undefined });
    return { got, off };
  };

  it("작업자 프로세스가 저장한 사건이 api 프로세스의 같은 사용자 연결에 한 번 닿는다 (다른 사용자에게는 안 간다)", async () => {
    const mine = listen(api, me);
    const theirs = listen(api, other);
    const own = listen(worker, me);
    const saved = await worker.app.get(ChatService).publish(me, say("작업자에서"));
    await waitFor(() => mine.got.length === 1);
    expect(mine.got[0]).toEqual({ eventId: saved.eventId, event: say("작업자에서") });
    // 저장한 프로세스의 연결은 직접 받았으므로 알림으로 두 번 받지 않는다
    expect(own.got).toHaveLength(1);
    await new Promise((r) => setTimeout(r, 200));
    expect(mine.got).toHaveLength(1);
    expect(theirs.got).toHaveLength(0);
    mine.off();
    theirs.off();
    own.off();
  });

  it("NOTIFY를 직접 보내도 저장된 행이 있을 때만 닿는다 (없는 행, 다른 사용자의 행은 무시)", async () => {
    const mine = listen(api, me);
    const repo = api.app.get(ChatRepository);
    await repo.notify(CHAT_NOTIFY_CHANNEL, JSON.stringify({ origin: "x", userId: me, eventId: "0190c0de-0000-7000-8000-00000000ffff" }));
    await repo.notify(CHAT_NOTIFY_CHANNEL, "깨진 글");
    const saved = await worker.app.get(ChatService).publish(other, say("남의 것"));
    await repo.notify(CHAT_NOTIFY_CHANNEL, JSON.stringify({ origin: "x", userId: me, eventId: saved.eventId }));
    await new Promise((r) => setTimeout(r, 300));
    expect(mine.got).toHaveLength(0);
    mine.off();
  });

  it("작업자가 잇달아 저장한 사건은 저장한 순서대로 닿는다 (진행 카드 끝, 다녀옴, 평가)", async () => {
    const mine = listen(api, me);
    const service = worker.app.get(ChatService);
    const saved = [];
    for (const text of ["하나", "둘", "셋", "넷", "다섯"]) saved.push(await service.publish(me, say(text)));
    await waitFor(() => mine.got.length === saved.length);
    expect(mine.got.map((item) => item.eventId)).toEqual(saved.map((item) => item.eventId));
    mine.off();
  });
});
