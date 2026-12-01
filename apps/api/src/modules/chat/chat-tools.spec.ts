import { API_ROUTES, ChatEventSchema } from "@yongi/shared";
import type { Address, ChatEvent } from "@yongi/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb } from "../../../test/db";
import type { TestDb } from "../../../test/db";
import { insertUser } from "../../../test/fixtures";
import { startApp } from "../../../test/harness";
import type { TestApp } from "../../../test/harness";
import { authUser, fakeSessionModule } from "../../../test/session";
import { DbModule } from "../../db/db.module";
import { LLM_PROVIDER } from "../agent/llm/llm-provider";
import { RecordedLlmProvider } from "../agent/llm/recorded-llm.provider";
import { ChatModule } from "./chat.module";

// verify-allow: R10 시험용 가짜 주소 (체인 값 아님)
const WALLET = "0x00000000000000000000000000000000000000d4" as Address;

type Frame = { id?: string; event: ChatEvent };

/** 실제 모듈 그래프(연결, 목 상태 Postgres, 카드, 확인 토큰)에 도구를 부르는 녹화 모델만 끼운 끝에서 끝까지 시험. */
describe("POST /chat/messages 도구 차례 (실제 Postgres, 녹화 모델)", () => {
  let t: TestDb;
  let app: TestApp;
  let me: string;
  const llm = new RecordedLlmProvider([
    {
      when: "점심 시켜 줘",
      steps: [
        [{ type: "text", text: "찾아볼게용" }, { type: "tool_call", id: "1", name: "search_services", input: { kind: "order", query: "김밥" } }, { type: "done" }],
        [{ type: "tool_call", id: "2", name: "get_offer", input: { serviceId: "order-mock", offerRef: "gimbap" } }, { type: "done" }],
        [{ type: "tool_call", id: "3", name: "draft_errand", input: { kind: "order", serviceId: "order-mock", offerRef: "gimbap", params: { qty: 2 } } }, { type: "done" }],
        [{ type: "text", text: "카드를 띄웠어용" }, { type: "done" }],
      ],
    },
  ]);

  beforeAll(async () => {
    t = await createTestDb();
    me = await insertUser(t.db, { yongiName: "꽃순이", species: "flower" });
    app = await startApp(
      { imports: [DbModule, fakeSessionModule({ tok: authUser(me, WALLET) }), ChatModule], config: { databaseUrl: t.url } },
      (b) => b.overrideProvider(LLM_PROVIDER).useValue(llm),
    );
  });
  afterAll(async () => {
    await app.close();
    await t.drop();
  });

  it("점심 시켜 줘: 글 조각, 확인 카드(저장됨, id 있음), 글 조각, 저장된 say, done. 카드는 기록에도 남고 심부름은 확인 기다림", async () => {
    const res = await fetch(app.url + "/api" + API_ROUTES.chatMessages.path, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer tok" },
      body: JSON.stringify({ text: "점심 시켜 줘", clientMessageId: "cm-lunch" }),
    });
    expect(res.status).toBe(200);
    const frames: Frame[] = (await res.text())
      .split("\n\n")
      .filter((raw) => raw.trim() !== "")
      .map((raw) => {
        const id = raw.split("\n").find((l) => l.startsWith("id: "))?.slice(4);
        const data = raw.split("\n").find((l) => l.startsWith("data: "))?.slice(6) ?? "";
        return { ...(id === undefined ? {} : { id }), event: ChatEventSchema.parse(JSON.parse(data)) };
      });
    expect(frames.map((f) => f.event.type)).toEqual(["token", "confirm_card", "token", "say", "done"]);
    const cardFrame = frames[1];
    if (cardFrame?.event.type !== "confirm_card") throw new Error("카드 사건이 없다");
    expect(cardFrame.id).toBeDefined();
    expect(cardFrame.event.card).toMatchObject({ action: "pay", say: expect.stringContaining("7,000원"), consentToken: expect.any(String) });
    expect(frames[3]?.event).toMatchObject({ type: "say", text: "찾아볼게용\n카드를 띄웠어용" });

    // 기록(GET /chat/history)에도 카드 사건이 남는다
    const { rows } = await t.pool.query("select content_json from chat_messages where user_id = $1 and id = $2", [me, cardFrame.id]);
    expect((rows[0] as { content_json: { type: string } }).content_json.type).toBe("confirm_card");
    const errand = await t.pool.query("select status, amount::text from errands where id = $1", [cardFrame.event.card.errandId]);
    expect(errand.rows).toEqual([{ status: "awaiting_confirm", amount: (7000n * 10n ** 18n).toString() }]);
    // 확인 토큰은 해시로만 저장되고, 이 카드의 consent 행은 아직 쓰이지 않았다 (돈은 나가지 않았다)
    const consent = await t.pool.query("select used_at from consents where errand_id = $1", [cardFrame.event.card.errandId]);
    expect(consent.rows).toEqual([{ used_at: null }]);
  });
});
