import { Inject, Injectable, Logger } from "@nestjs/common";
import { AppError, formatWon } from "@yongi/shared";
import type { ActivityKind, AskOption, ConfirmCard, ConnectCard, WriteCard } from "@yongi/shared";
import { APP_CONFIG } from "../../config/config";
import type { AppConfig } from "../../config/config";
import { EventEmitter2 } from "@nestjs/event-emitter";
import { EVENTS } from "../../common/events";
import type { ChatPublishEvent } from "../../common/events";
import { uuidv7 } from "../../common/ids";
import { CLOCK } from "../../common/clock";
import type { Clock } from "../../common/clock";
import { CardsService } from "../cards/cards.service";
import { ConnectorsService } from "../connectors/connectors.service";
import { ErrandsService } from "../errands/errands.service";
import { ErrandActionsService } from "../errand-actions/errand-actions.service";
import { PermsService } from "../perms/perms.service";
import { UsersService } from "../users/users.service";
import { CallsService } from "../calls/calls.service";
import { MarketService } from "../market/market.service";
import { PeerService } from "../peer/peer.service";
import { MAX_CARD_TOOLS } from "./limits";
import { LLM_PROVIDER } from "./llm/llm-provider";
import { PHOTO_PLACEHOLDER_RE } from "./llm/llm-provider";
import type { LlmImage, LlmMessage, LlmProvider, LlmToolCall } from "./llm/llm-provider";
import { DashFilter } from "./output-filter";
import { buildOwnerQuestionNote, buildPeerBuyerPrompt, buildPeerSellerPrompt, PEER_BUYER_DONE, PEER_BUYER_MAX_QUESTIONS } from "./prompts/peer.ko";
import { buildSystemPrompt } from "./prompts/system.ko";
import { AgentToolRegistry } from "./tools/registry";
import { activityOfTool } from "./tools/tool-activity";

/** 에이전트 차례를 여는 이유 (agent-runtime.md "확장 지점"). 지금은 사용자 말 하나. 사건 trigger는 뒤 단계가 더한다. */
/** `images`: 이 말에 붙은 사용자 사진 (Y-35, 서버 사본만). 사용자 말의 차례에만 간다. */
/** 끝난 거래: 용이끼리 이야기를 더 잇지 않는다 */
/** 용이끼리 차례에서만 쓰는 도구 (사용자 말의 차례에는 주지 않는다) */
const PEER_ONLY_TOOLS: ReadonlySet<string> = new Set(["peer_answer", "peer_ask_owner"]);
const PEER_CLOSED_DEAL: ReadonlySet<string> = new Set(["failed", "released", "refunded"]);

export type AgentTrigger = { kind: "user_message"; text: string; images?: readonly LlmImage[] } | { kind: "peer_turn"; side: "seller" | "buyer"; threadId: string; dealId: string };
/** 차례가 내보내는 것: 글 조각, 서버가 만든 확인 카드 (chat이 confirm_card 사건으로 저장하고 보낸다). */
export type AgentTurnEvent = { type: "token"; text: string } | { type: "activity"; kind: ActivityKind } | { type: "card"; card: ConfirmCard } | { type: "write_card"; card: WriteCard } | { type: "connect_card"; card: ConnectCard } | { type: "ask"; options: AskOption[] };

/**
 * `activity`: 도구를 부르기 전에 `activity` 사건을 내보낸다 (대화 응답 SSE만 켠다, 저장하지 않는다).
 * `signal`: 멈추기 (DR-90). 글을 받는 중이거나 다음 모델 호출 전이면 바로 끝낸다. 이미 시작한 도구는 끝까지 하고(돈과 쓰기 도구가 반쯤 멈추지 않게),
 * 멈췄을 때 모아 둔 글과 질문 선택지는 내보내지 않는다. 멈추기는 이미 띄운 카드와 확인된 일을 건드리지 않는다.
 * 사람이 멈춘 뒤에 그 도구가 낸 카드는 내보내지 않고 닫는다 (DR-94, `closeStoppedCard`: 확인할 수 없게 한다, 돈은 원래 움직이지 않았다). 앱의 60초 포기(giveUp)는 카드를 그대로 내보낸다.
 */
export type AgentTurnOptions = { activity?: boolean; signal?: AbortSignal };

/** 앱이 60초 기다리다 포기한 멈추기 (`giveUp`)를 `AbortSignal.reason`으로 알리는 값. 사람이 누른 멈추기와 가른다: 포기는 카드를 닫지 않고 기억도 하지 않는다 (DR-94). */
export const GIVE_UP_REASON = "give-up";

type Counters = { toolCalls: number; cardTools: number };
type ToolRun = { content: string; keepOnStop?: true; card?: ConfirmCard; writeCard?: WriteCard; connectCard?: ConnectCard; ask?: { question: string; options: AskOption[] }; onDropped?: () => Promise<void> };

const ABORTED = "aborted" as const;
/** 다음 조각을 기다리되 멈추기 신호가 먼저 오면 "aborted". 신호가 없으면 그냥 기다린다. */
async function nextOrAbort<T>(iterator: AsyncIterator<T>, signal: AbortSignal | undefined): Promise<IteratorResult<T> | typeof ABORTED> {
  if (signal === undefined) return iterator.next();
  if (signal.aborted) return ABORTED;
  return await new Promise((resolve, reject) => {
    const onAbort = (): void => resolve(ABORTED);
    signal.addEventListener("abort", onAbort, { once: true });
    iterator.next().then(
      (value) => {
        signal.removeEventListener("abort", onAbort);
        resolve(value);
      },
      (error: unknown) => {
        signal.removeEventListener("abort", onAbort);
        reject(error);
      },
    );
  });
}

const json = (value: unknown): string => JSON.stringify(value, (_k, v: unknown) => (typeof v === "bigint" ? v.toString(10) : v));

/**
 * agent: LLM 계획 루프, 도구 실행, 말 거르기 (agent-runtime.md "루프").
 * 한 차례: 모델 호출 -> 도구 호출이 오면 서버가 실행해 결과를 돌려주고 다시 모델 호출 -> 글만 오면 끝.
 * 한 메시지에 도구 10회, 카드 도구 2회가 상한이고, 도구는 허용 목록과 등록부 안에서만, 입력은 zod로 검사한다. 모델이 속아도 닿는 곳은 확인 카드까지다:
 * 도구에는 결제나 전화를 시작하는 길이 없다 (CLAUDE.md 3). 아직 없는 것: 하루 토큰 상한(llm_usage), 서버 사실과 다른 숫자 거르기 (줄표 거르기만 있다).
 */
@Injectable()
export class AgentService {
  private readonly logger = new Logger("Agent");

  constructor(
    @Inject(ConnectorsService) protected readonly connectors: ConnectorsService,
    @Inject(ErrandsService) protected readonly errands: ErrandsService,
    @Inject(ErrandActionsService) protected readonly errandActions: ErrandActionsService,
    @Inject(PermsService) protected readonly perms: PermsService,
    @Inject(UsersService) protected readonly users: UsersService,
    @Inject(CallsService) protected readonly calls: CallsService,
    @Inject(MarketService) protected readonly market: MarketService,
    @Inject(PeerService) protected readonly peer: PeerService,
    @Inject(CardsService) protected readonly cards: CardsService,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(AgentToolRegistry) private readonly registry: AgentToolRegistry,
    @Inject(LLM_PROVIDER) protected readonly llm: LlmProvider,
    @Inject(EventEmitter2) private readonly events: EventEmitter2,
  ) {}

  /**
   * 에이전트 한 차례 (입구는 이 하나, Y-16). `history`는 이 말 앞의 최근 대화 (chat이 골라 준다, 이 말은 안 들어 있다).
   * 모델에는 시스템 프롬프트(용이 이름과 종만)와 대화 글, 도구 결과만 간다. 카드는 모델에 주지 않고 `card` 사건으로 내보낸다.
   */
  async *runTurn(userId: string, trigger: AgentTrigger, history: readonly LlmMessage[], opts: AgentTurnOptions = {}): AsyncGenerator<AgentTurnEvent> {
    const user = await this.users.get(userId);
    let system: string;
    let messages: LlmMessage[];
    let allowed: ReadonlySet<string>;
    let peer: { threadId: string; dealId: string } | undefined;
    if (trigger.kind === "peer_turn") {
      // 용이끼리 차례: 판매자 용이가 구매자 용이의 질문에 답한다. 입력은 매물 공개 정보와 이야기뿐이고 도구는 peer_answer 하나다 (한계 가격은 이 길에 없다)
      const deal = await this.market.getDeal(userId, trigger.dealId);
      if (trigger.side === "buyer") {
        // 구매자 용이의 차례: 질문은 PEER_BUYER_MAX_QUESTIONS번까지, 처음이거나 판매자 용이가 답한 뒤에만 묻는다. 도구 없이 질문 글 하나를 쓰고, 적는 것은 호출한 쪽이 market.ask로 한다.
        // 더 물을 것이 없으면 모델이 PEER_BUYER_DONE만 쓰고, 호출한 쪽은 적지 않는다 (이야기가 거기서 끝난다)
        if (PEER_CLOSED_DEAL.has(deal.status)) return;
        const said = deal.lines.filter((l) => l.from !== "system");
        if (said.filter((l) => l.from === "mine").length >= PEER_BUYER_MAX_QUESTIONS) return;
        if (said.at(-1)?.from === "mine") return;
        // 이 거래에 묶인 구하기 (맞춘 것이 먼저)
        const wants = (await this.market.mine(userId)).wants;
        const want = wants.find((w) => w.status === "matched") ?? wants.find((w) => w.status === "wanting");
        system = buildPeerBuyerPrompt(user.yongiName ?? "용이", {
          wantSummary: want?.summary ?? deal.listing.title,
          wantConditions: want?.conditions ?? [],
          title: deal.listing.title,
          body: deal.listing.body,
          priceShown: formatWon(BigInt(deal.listing.priceShown)),
          area: deal.listing.area,
          slots: deal.listing.slots,
        });
        // 지난 이야기: 내 질문은 assistant, 판매자 용이의 답은 user (판매자 쪽 길과 같은 꼴). 마지막에 다음 질문을 청한다
        const asked = said.filter((l) => l.from === "mine").length;
        messages = [
          ...said.map((l) => ({ role: l.from === "theirs" ? ("user" as const) : ("assistant" as const), content: l.text })),
          {
            role: "user",
            content:
              asked === 0
                ? "판매자 용이에게 할 질문을 써 줘."
                : "판매자 용이의 답을 들었어. 구하는 조건 중 아직 확인 안 된 것이 있으면 다음 질문을 써 줘 (" + (PEER_BUYER_MAX_QUESTIONS - asked) + "번 남음). 더 물을 것이 없으면 \"" + PEER_BUYER_DONE + "\"만 써.",
          },
        ];
        allowed = new Set();
        peer = undefined;
      } else {
      const turns: LlmMessage[] = deal.lines.filter((l) => l.from !== "system").map((l) => ({ role: l.from === "theirs" ? ("user" as const) : ("assistant" as const), content: l.text }));
      // 마지막이 상대의 말이 아니면 답할 것이 없다
      if (turns.at(-1)?.role !== "user") return;
      // 판매자에게 이미 물어 답을 기다리는 물음이 있으면 또 묻지 않는다 (한 거래에 하나): 그 도구는 이번 차례에 주지 않는다
      const openOwnerQuestion = await this.market.ownerQuestionOf(trigger.dealId);
      system = buildPeerSellerPrompt(user.yongiName ?? "용이", { title: deal.listing.title, body: deal.listing.body, priceShown: formatWon(BigInt(deal.listing.priceShown)), area: deal.listing.area, slots: deal.listing.slots, threadId: trigger.threadId, ...(openOwnerQuestion === undefined ? {} : { openOwnerQuestion }) });
      messages = turns;
      allowed = new Set(openOwnerQuestion === undefined ? ["peer_answer", "peer_ask_owner"] : ["peer_answer"]);
      peer = { threadId: trigger.threadId, dealId: trigger.dealId }; // 차례마다 새 객체 (도구가 asked를 켠다)
      }
    } else {
      system = buildSystemPrompt({ yongiName: user.yongiName, species: user.species as "forest" | "water" | "flower" | "star" | null });
      // 판매자 용이가 이 사용자에게 물어 둔 물음이 열려 있을 때만 답 잇기 도구를 주고, 물음을 모델에 알린다 (구매자 글이라 wrapData로 감싼다)
      // 읽지 못해도 사용자 말의 차례는 평소대로 돈다 (물음이 없는 것으로 본다)
      const openQuestions = await this.market.openOwnerQuestions(userId).catch((e: unknown) => {
        this.logger.warn("열린 판매자 물음을 못 읽었다 " + (e instanceof AppError ? e.code : e instanceof Error ? e.name : "unknown"));
        return [];
      });
      if (openQuestions.length > 0) system += "\n" + buildOwnerQuestionNote(openQuestions);
      messages = [...history, { role: "user", content: trigger.text, ...(trigger.images === undefined || trigger.images.length === 0 ? {} : { images: trigger.images }) }];
      // 용이끼리 차례에서만 쓰는 도구는 사용자 말의 차례에 주지 않는다
      allowed = new Set(this.registry.names().filter((n) => !PEER_ONLY_TOOLS.has(n) && (n !== "peer_relay_answer" || openQuestions.length > 0)));
    }
    // 사진은 사용자 말의 차례에서만 모델에 간다. 용이끼리 차례(위 두 갈래)의 입력은 거래 글뿐이라 사진이 들어올 길이 없고, 여기서 한 번 더 확인한다 (Y-35)
    if (trigger.kind !== "user_message" && messages.some((m) => m.images !== undefined)) throw new AppError("INTERNAL", "사진은 사용자 말의 차례에만 간다");
    const photoIds = messages.flatMap((m) => (m.images ?? []).map((i) => i.photoId));
    const hasPhotos = photoIds.length > 0;
    // 로그에는 사진 id만 남긴다 (사진 내용, 주소, 글 없음)
    if (hasPhotos) this.logger.log("사진 입력 user=" + userId + " photoIds=" + photoIds.join(","));
    const signal = opts.signal;
    const stopped = (): boolean => signal?.aborted === true;
    /** 마지막으로 내보낸 하는 일 (같은 일을 거듭 보내지 않는다). 대화 응답은 첫 사건(thinking 또는 photo)을 직접 보낸다 */
    let lastActivity: ActivityKind | undefined = "thinking";
    const filter = new DashFilter();
    const counters: Counters = { toolCalls: 0, cardTools: 0 };
    const cards: ConfirmCard[] = [];
    /** ask_user의 선택지 (한 차례에 하나, 마지막 것). 말이 끝난 뒤 맨 끝에 내보낸다: 줄이 질문 말풍선 아래에 붙게 (DR-38) */
    let asked: { question: string; options: AskOption[] } | undefined;
    let spoke = false;
    /** 쓰기 카드나 연결 카드의 용이 말 (모델이 말을 안 했을 때 서버 글을 쓴다) */
    let writeSay: string | undefined;
    const usage = { prompt: 0, completion: 0, rounds: 0 };
    const maxCalls = this.config.agent.maxToolCalls;
    try {
      for (;;) {
        if (stopped()) return; // 멈추기: 다음 모델 호출 전
        // 도구 호출을 다 썼으면 도구 없이 불러 말로 마무리하게 한다
        const toolsLeft = counters.toolCalls < maxCalls;
        const calls: LlmToolCall[] = [];
        let roundText = "";
        let separate = spoke;
        const stream = this.llm.stream({ system, messages, tools: toolsLeft ? this.registry.defs(allowed) : [], ...(signal === undefined ? {} : { signal }) })[Symbol.asyncIterator]();
        for (;;) {
          // 글이 오기를 기다리는 동안에도 멈추기가 바로 듣는다 (모델이 첫 글자를 늦게 줘도 멈춘다)
          const step = await nextOrAbort(stream, signal);
          if (step === "aborted") {
            void Promise.resolve(stream.return?.()).catch(() => undefined);
            return;
          }
          if (step.done === true) break;
          const chunk = step.value;
          if (chunk.type === "text") {
            const text = filter.push(chunk.text);
            if (text === "") continue;
            // 도구를 사이에 두고 이어지는 글은 줄을 바꿔 붙인다
            lastActivity = undefined; // 글이 다시 오면 앱의 한 줄은 지워진다 (첫 token이 지운다)
            yield { type: "token", text: separate ? "\n" + text : text };
            separate = false;
            spoke = true;
            roundText += text;
          } else if (chunk.type === "tool_call") {
            calls.push({ id: chunk.id, name: chunk.name, input: chunk.input });
          } else {
            // 토큰 수는 답 하나가 끝난 뒤 한 번에 적는다 (아래 finally, 글은 적지 않는다). 하루 상한(llm_usage)은 아직 없다.
            usage.rounds += 1;
            usage.prompt += chunk.usage?.promptTokens ?? 0;
            usage.completion += chunk.usage?.completionTokens ?? 0;
            if (chunk.finishReason === "length" || chunk.finishReason === "content_filter") this.logger.warn("llm 답이 온전하지 않다 finish=" + chunk.finishReason);
          }
        }
        const rest = filter.flush();
        if (rest !== "") {
          yield { type: "token", text: rest };
          roundText += rest;
        }
        if (calls.length === 0) break;
        if (!toolsLeft) {
          // 도구를 줄 수 없는데 모델이 도구를 불렀다: 부름은 무시하고 끝낸다
          this.logger.warn("도구 상한 뒤에 모델이 도구를 불렀다");
          break;
        }
        messages.push({ role: "assistant", content: roundText, toolCalls: calls });
        for (const call of calls) {
          if (stopped()) return; // 멈추기: 아직 시작하지 않은 도구는 하지 않는다
          if (opts.activity === true) {
            const kind = activityOfTool(call.name);
            if (kind !== lastActivity) {
              lastActivity = kind;
              yield { type: "activity", kind };
            }
          }
          // 이미 시작한 도구는 끝까지 한다 (멈추기가 와도 돈이나 쓰기 도구가 반쯤 하다 멈추지 않는다)
          const run = await this.runTool(userId, call, counters, maxCalls, trigger.kind === "peer_turn" ? [] : messages.filter((m) => m.role === "user").map((m) => m.content.replace(PHOTO_PLACEHOLDER_RE, "")), allowed, peer, hasPhotos);
          messages.push({ role: "tool", content: run.content, toolCallId: call.id });
          if (stopped() && signal?.reason !== GIVE_UP_REASON && run.keepOnStop !== true) {
            // 사람이 멈춘 뒤에 끝난 도구: 카드는 그리지 않고 닫는다 (멈추기 전에 이미 내보낸 카드는 그대로).
            // 예외: 이미 있는 초안을 고친 도구(keepOnStop)는 새 카드를 그대로 내보낸다 (옛 카드가 지나 버려서, 닫으면 사용자에게 쓸 수 있는 카드가 없다)
            await this.closeStoppedCard(run);
            return;
          }
          if (run.card !== undefined) {
            cards.push(run.card);
            yield { type: "card", card: run.card };
          }
          if (run.writeCard !== undefined) {
            writeSay ??= run.writeCard.say;
            yield { type: "write_card", card: run.writeCard };
          }
          if (run.connectCard !== undefined) {
            writeSay ??= run.connectCard.say;
            yield { type: "connect_card", card: run.connectCard };
          }
          if (run.ask !== undefined) asked = run.ask;
        }
        if (stopped()) return; // 멈추기: 도구와 그 카드를 마친 뒤 다음 모델 호출은 하지 않는다
      }
    } catch (error) {
      // 공급자 오류는 상태 번호와 공급자 코드 이름만 들어 있다 (키, 글 없음). 429 insufficient_quota 같은 것이 로그에 보이게.
      if (error instanceof AppError) this.logger.warn("llm 오류 " + error.code + ": " + error.message);
      throw error;
    } finally {
      this.logger.log("llm 사용 user=" + userId + " rounds=" + usage.rounds + " prompt=" + usage.prompt + " completion=" + usage.completion + " tools=" + counters.toolCalls);
    }
    // 카드는 떴는데 모델이 말을 안 했으면 카드의 용이 말(서버가 쓴 글)을 쓴다. 새 문구를 만들지 않는다
    const first = cards[0];
    if (!spoke && first !== undefined) yield { type: "token", text: first.say };
    else if (!spoke && writeSay !== undefined) yield { type: "token", text: writeSay };
    else if (!spoke && asked !== undefined) yield { type: "token", text: asked.question };
    if (asked !== undefined) yield { type: "ask", options: asked.options };
  }

  /**
   * 멈춘 뒤 도구가 낸 카드를 닫는다 (DR-94): 확인할 수 없게 한다. 카드는 내보내지도 저장하지도 않으므로 확인 토큰은 누구에게도 가지 않는다. 여기서는 카드에 딸린 초안을 정리한다:
   * 도구가 준 닫기(`onDropped`, 쓰기 제안 거절 등)가 있으면 그것을, 아니면 확인 카드의 심부름을 서버가 그만둔다 (`declined`, 출처 server: 사용자 길의 체인 조회가 없어 실패로 카드 없는 채 남지 않는다).
   * 그만둘 수 없는 상태(이미 진행 중, 취소 카드의 진행 중 심부름)는 건드리지 않는다. 돈과 전화는 사용자가 확인한 뒤에만 움직이므로 이 길에 없다. 실패해도 멈춤은 계속된다.
   */
  private async closeStoppedCard(run: ToolRun): Promise<void> {
    try {
      if (run.onDropped !== undefined) await run.onDropped();
      else if (run.card !== undefined && run.card.action !== "cancel") await this.errands.applyEvent(run.card.errandId, { type: "declined", source: "server" });
    } catch (error) {
      this.logger.warn("멈춘 뒤 카드를 닫지 못했다 " + (error instanceof AppError ? error.code : "unknown"));
    }
  }

  /**
   * 사용자 말 없이 에이전트 차례를 돌려야 할 때(후보 대신 글로 답함, 용이끼리 이야기의 차례): 차례를 돌려 나온 카드와 글을 대화 사건으로 싣는다.
   * 글은 모아 하나의 말(say)로, 카드는 그 자리에서 confirm_card로. 실패는 던지지 않고 적는다 (사건 처리기가 터지지 않게).
   */
  async runAndPublish(userId: string, trigger: AgentTrigger, history: readonly LlmMessage[]): Promise<void> {
    let text = "";
    let ask: AskOption[] | undefined;
    try {
      for await (const e of this.runTurn(userId, trigger, history)) {
        if (e.type === "token") text += e.text;
        else if (e.type === "activity") continue; // 이 길은 앱 응답이 아니다 (켜지 않았지만 타입을 좁힌다)
        else if (e.type === "ask") ask = e.options;
        else if (e.type === "write_card") await this.events.emitAsync(EVENTS.chatPublish, { userId, event: { type: "write_card", card: e.card } } satisfies ChatPublishEvent);
        else if (e.type === "connect_card") await this.events.emitAsync(EVENTS.chatPublish, { userId, event: { type: "connect_card", card: e.card } } satisfies ChatPublishEvent);
        else await this.events.emitAsync(EVENTS.chatPublish, { userId, event: { type: "confirm_card", card: e.card } } satisfies ChatPublishEvent);
      }
    } catch (e) {
      this.logger.warn("차례를 돌리지 못했다 " + (e instanceof AppError ? e.code : e instanceof Error ? e.name : "unknown"));
      return;
    }
    if (text.trim() !== "") await this.events.emitAsync(EVENTS.chatPublish, { userId, event: { type: "say", messageId: uuidv7(), text } } satisfies ChatPublishEvent);
    if (ask !== undefined && text.trim() !== "") await this.events.emitAsync(EVENTS.chatPublish, { userId, event: { type: "ask_card", options: ask } } satisfies ChatPublishEvent);
  }

  /** 도구 호출 하나: 허용 목록과 등록부, 상한, 입력 검사 순서로 거르고 실행한다. 어떤 실패도 모델에게 오류 결과로 돌려주고 차례는 계속된다. */
  private async runTool(userId: string, call: LlmToolCall, counters: Counters, maxCalls: number, userTexts: readonly string[], allowed: ReadonlySet<string>, peer?: { threadId: string; dealId: string }, hasPhotos = false): Promise<ToolRun> {
    counters.toolCalls += 1;
    if (counters.toolCalls > maxCalls) return { content: json({ error: "TOOL_LIMIT", message: "도구는 한 메시지에 " + maxCalls + "번까지다. 지금까지 알아낸 것으로 말로 답한다" }) };
    const tool = allowed.has(call.name) ? this.registry.get(call.name) : undefined;
    if (tool === undefined) {
      this.logger.warn("허용되지 않은 도구 요청 user=" + userId + " name=" + call.name.slice(0, 40));
      return { content: json({ error: "UNKNOWN_TOOL", message: "그런 도구는 없다" }) };
    }
    if (tool.emitsCard) {
      if (counters.cardTools >= MAX_CARD_TOOLS) return { content: json({ error: "CARD_LIMIT", message: "카드는 한 메시지에 " + MAX_CARD_TOOLS + "장까지다" }) };
      counters.cardTools += 1;
    }
    const parsed = tool.input.safeParse(call.input ?? {});
    if (!parsed.success) {
      const fields = [...new Set(parsed.error.issues.map((i) => i.path.join(".") || "(입력)"))];
      return { content: json({ error: "BAD_ARGUMENTS", fields, message: "입력이 맞지 않는다. 다시 확인한다" }) };
    }
    try {
      const out = await tool.run(parsed.data, { userId, nowMs: this.clock.nowMs(), userTexts, hasPhotos, ...(peer === undefined ? {} : { peer }) });
      if (out.card !== undefined && !tool.emitsCard) {
        // 카드를 낼 수도 있는 도구: 낸 카드가 카드 상한을 넘으면 버리고 모델에 알린다
        if (counters.cardTools >= MAX_CARD_TOOLS) {
          // 결과(찾은 후보 등)는 모델에 그대로 주고 카드만 버린다. 카드에 딸린 심부름은 닫는다
          await out.onDropped?.().catch(() => undefined);
          const body = typeof out.result === "object" && out.result !== null ? { ...(out.result as object), cardDropped: true, cardNote: "카드는 한 메시지에 " + MAX_CARD_TOOLS + "장까지라 이 카드는 띄우지 않았다" } : { result: out.result, cardDropped: true };
          return { content: json(body) };
        }
        counters.cardTools += 1;
      }
      return { content: json(out.result), ...(out.card === undefined ? {} : { card: out.card }), ...(out.writeCard === undefined ? {} : { writeCard: out.writeCard }), ...(out.connectCard === undefined ? {} : { connectCard: out.connectCard }), ...(out.ask === undefined ? {} : { ask: out.ask }), ...(out.onDropped === undefined ? {} : { onDropped: out.onDropped }), ...(out.keepOnStop === true ? { keepOnStop: true as const } : {}) };
    } catch (error) {
      if (error instanceof AppError) return { content: json({ error: error.code, message: error.message }) };
      this.logger.error("도구 오류 name=" + tool.name + " " + (error instanceof Error ? error.name : "unknown"));
      return { content: json({ error: "INTERNAL", message: "도구를 쓰다 막혔다" }) };
    }
  }
}
