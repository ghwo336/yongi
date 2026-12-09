import { Inject, Injectable, Logger } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";
import { EventEmitter2 } from "@nestjs/event-emitter";
import { AppError, ServiceId } from "@yongi/shared";
import type { ChatEvent, ConfirmCard } from "@yongi/shared";
import { EVENTS } from "../../common/events";
import type { CallEventNotice, ChatPublishEvent, ErrandAnsweredEvent, PeerTurnEvent } from "../../common/events";
import { uuidv7 } from "../../common/ids";
import { StoredCallSchema, TrainPickContextSchema } from "../cards/errand-record";
import { AgentService } from "./agent.service";
import { StoredPickSchema } from "./tools/pick";
import { AgentToolsRegistrar } from "./tools/register";
import { PEER_BUYER_DONE } from "./prompts/peer.ko";
import { reserve } from "./tools/reservation-flow";
import { wrapData } from "./tools/tool";

/** 전화 심부름이 끝난 뒤 이어갈 예약을 되살리는 errand-actions의 길 (아직 없을 수 있다: 없으면 이어가지 않고 알린다). */
type AfterCall = { draftReservationAfterCall?: (userId: string, errandId: string) => Promise<{ card: ConfirmCard } | undefined> };

/**
 * 사용자 행동이 끝난 뒤 에이전트가 이어가는 일 (사건으로 받는다):
 * - `errand.answered`: 예약 후보 줄을 눌렀다(`pick`)면 그 후보로 예약 카드를, 글로 답했다면(예: "아니 역삼으로") 에이전트 차례를 다시 돌린다.
 * - `call.event`의 끝: 전화로 자리를 확인한 예약(`parentId`로 이어진 전화 심부름)은 통화가 끝나면 보증금 확인 카드를 이어서 띄운다 (call-shop.md 흐름 7).
 * 카드는 모두 서버가 만들고(모델 글 없음) 대화 사건으로 싣는다. 돈과 전화는 여기서 시작하지 않는다.
 */
@Injectable()
export class AgentFollowUps {
  private readonly logger = new Logger("AgentFollowUps");

  constructor(
    @Inject(AgentToolsRegistrar) private readonly registrar: AgentToolsRegistrar,
    @Inject(AgentService) private readonly agent: AgentService,
    @Inject(EventEmitter2) private readonly events: EventEmitter2,
  ) {}

  private get deps() {
    return this.registrar.deps;
  }

  private publish(userId: string, event: ChatEvent): void {
    void this.events.emitAsync(EVENTS.chatPublish, { userId, event } satisfies ChatPublishEvent).catch((e: unknown) => this.logger.warn("대화 사건을 못 보냈다 " + (e instanceof Error ? e.name : "unknown")));
  }

  @OnEvent(EVENTS.errandAnswered)
  async onAnswered(event: ErrandAnsweredEvent): Promise<void> {
    const errand = await this.deps.errands.find(event.errandId);
    if (errand === null || errand.userId !== event.userId) return;
    // 열차 카드에 글로 답했다 (고르기는 errand-actions가 이어 준다): 방금 보여 준 열차를 앞에 붙여 차례를 다시 돌린다
    const trains = TrainPickContextSchema.safeParse(errand.quote);
    if (trains.success && "text" in event.answer) {
      try {
        const shown = trains.data.trainPick.candidates.map((c) => wrapData({ source: "transport-timetable", text: c.title }) + " offerRef=" + wrapData({ source: "transport-timetable", text: c.offerRef })).join("; ");
        await this.agent.runAndPublish(errand.userId, { kind: "user_message", text: event.answer.text }, [{ role: "assistant", content: "방금 보여 준 열차 후보 (serviceId=transport-timetable): " + shown }]);
      } catch (e) {
        this.logger.warn("답을 잇지 못했다 errand=" + errand.id + " " + (e instanceof AppError ? e.code : e instanceof Error ? e.name : "unknown"));
      } finally {
        await this.deps.errands.applyEvent(errand.id, { type: "declined", source: "server" }).catch(() => undefined);
      }
      return;
    }
    const pick = StoredPickSchema.safeParse(errand.quote);
    if (!pick.success) return;
    try {
      if ("optionId" in event.answer) {
        const optionId = event.answer.optionId;
        const chosen = pick.data.pick.candidates.find((c) => c.id === optionId);
        if (chosen === undefined) return;
        const out = await reserve(this.deps, { userId: errand.userId }, { serviceId: ServiceId.parse(chosen.serviceId), offerRef: chosen.offerRef, startAtMs: chosen.startAtMs, partySize: pick.data.pick.partySize });
        if (out.card !== undefined) this.publish(errand.userId, { type: "confirm_card", card: out.card });
        else this.publish(errand.userId, { type: "say", messageId: uuidv7(), text: "지금은 예약 서비스에 못 가용", errandId: errand.id });
      } else {
        // 글로 답했다: 모델이 후보를 알 수 있게 방금 보여 준 후보를 앞에 붙여 차례를 다시 돌린다
        const shown = pick.data.pick.candidates.map((c) => wrapData({ source: c.serviceId, text: c.shopName }) + " serviceId=" + c.serviceId + " offerRef=" + c.offerRef).join("; ");
        await this.agent.runAndPublish(errand.userId, { kind: "user_message", text: event.answer.text }, [{ role: "assistant", content: "방금 보여 준 예약 후보: " + shown }]);
      }
    } catch (e) {
      this.logger.warn("답을 잇지 못했다 errand=" + errand.id + " " + (e instanceof AppError ? e.code : e instanceof Error ? e.name : "unknown"));
      this.publish(errand.userId, { type: "say", messageId: uuidv7(), text: "지금은 예약 서비스에 못 가용", errandId: errand.id });
    } finally {
      // 후보 고르기용 심부름은 할 일을 마쳤다 (고른 예약은 새 심부름이다)
      await this.deps.errands.applyEvent(errand.id, { type: "declined", source: "server" }).catch(() => undefined);
    }
  }

  /**
   * 용이끼리 이야기의 차례 (peer가 낸다): 구매자 용이가 물었고 지금 판매자 용이의 차례이면 판매자 용이를 한 차례 돌린다.
   * 답은 peer_answer 도구로만 이야기에 적힌다 (거르기를 거쳐서). 구매자 쪽 차례나 중고가 아닌 이야기는 모델을 부르지 않는다. 실패는 적고 넘긴다.
   */
  @OnEvent(EVENTS.peerTurn)
  async onPeerTurn(event: PeerTurnEvent): Promise<void> {
    if (event.template !== "market") return;
    const errand = await this.deps.errands.find(event.toErrandId);
    if (errand === null || (errand.kind !== "sell" && errand.kind !== "buy")) return;
    try {
      // 막기가 걸린 거래: 차례를 돌리지 않는다 (모델도 안 부른다). 어느 쪽에도 막혔다고 알리지 않는다
      if (await this.deps.market.isDealBlocked(event.refId)) return;
      if (errand.kind === "sell") {
        for await (const _ of this.agent.runTurn(errand.userId, { kind: "peer_turn", side: "seller", threadId: event.threadId, dealId: event.refId }, [])) void _;
        return;
      }
      // 구매자 용이의 차례: 모델이 쓴 질문 글 하나를 market.ask로 적는다 (거르기를 거친다, 구매자의 최고가는 이 길에 없다).
      // 허용 목록에 구매자 쪽 도구가 없어 도구가 아니라 이 처리기가 적는다 (모델 글만 쓴다)
      let question = "";
      for await (const e of this.agent.runTurn(errand.userId, { kind: "peer_turn", side: "buyer", threadId: event.threadId, dealId: event.refId }, [])) if (e.type === "token") question += e.text;
      const trimmed = question.replace(/\s+/g, " ").trim().slice(0, 300);
      // 더 물을 것이 없다는 글(끝)이면 적지 않는다: 이야기가 거기서 끝난다
      if (trimmed !== "" && trimmed.replace(/[.!\s"]/g, "") !== PEER_BUYER_DONE) await this.deps.market.ask(event.refId, trimmed);
    } catch (e) {
      this.logger.warn("판매자 용이의 차례를 돌리지 못했다 thread=" + event.threadId + " " + (e instanceof AppError ? e.code : e instanceof Error ? e.name : "unknown"));
    }
  }

  @OnEvent(EVENTS.callEvent)
  async onCallEvent(notice: CallEventNotice): Promise<void> {
    if (notice.event.type !== "ended") return;
    const callErrand = await this.deps.errands.find(notice.errandId);
    if (callErrand === null || !StoredCallSchema.safeParse(callErrand.quote).success) return;
    const parent = callErrand.parentId == null ? null : await this.deps.errands.find(callErrand.parentId);
    if (parent === null || parent.kind !== "reservation" || parent.status !== "planning") return;
    if (notice.event.reason !== "completed") {
      // 전화가 안 됐다: 자리를 확인하지 못했으니 이 예약은 접는다 (사용자가 다시 시키면 새로 시작한다)
      await this.deps.errands.applyEvent(parent.id, { type: "declined", source: "server" }).catch(() => undefined);
      return;
    }
    const hook = (this.deps.errandActions as unknown as AfterCall).draftReservationAfterCall;
    if (hook === undefined) {
      this.logger.warn("전화 뒤에 예약을 잇는 길(draftReservationAfterCall)이 errand-actions에 없다 errand=" + parent.id);
      return;
    }
    const out = await hook.call(this.deps.errandActions, parent.userId, parent.id).catch(() => undefined);
    if (out !== undefined) this.publish(parent.userId, { type: "confirm_card", card: out.card });
  }
}
