import { Inject, Injectable } from "@nestjs/common";
import { ConnectorError, googleCalendarLive, googleCalendarWriter, orderMock, reservationMock, subscriptionMock, transportMock, transportTimetable } from "@yongi/connectors";
import type {
  BaseConnector, CalendarEventDraft, CalendarItem, InsertOutcome, CancelResult, Candidate, ConnectionHandle, ConnectorCtx, DataSourceConnector, ExternalStatus, Hold, Offer, PaidProof, PayableConnector, Placement, Quote, QuoteParams,
  SearchableConnector, SearchInput,
} from "@yongi/connectors";
import { AppError, MockServiceId, codeForConnectorError } from "@yongi/shared";
import type { ErrandKind, ServiceId } from "@yongi/shared";
import { CLOCK } from "../../common/clock";
import type { Clock } from "../../common/clock";
import { JobsService } from "../jobs/jobs.service";
import { MocksService } from "../mocks/mocks.service";
import { NotificationsService } from "../notifications/notifications.service";

/** 연결 호출 하나의 시간 제한 (interface.md MUST, errors.md: 넘기면 SERVICE_UNAVAILABLE). */
export const CONNECTOR_TIMEOUT_MS = 8000;

type Capability = BaseConnector["capabilities"][number];

/** 서버에 등록된 연결 (레지스트리에 한 줄씩, interface.md "확장 지점"). 구글 캘린더는 사용자 연결 토큰이 있어야 읽힌다 (`readCalendar`, 토큰은 `CalendarService`가 `withConnection`으로 넣는다). */
const REGISTERED: readonly BaseConnector[] = [orderMock, reservationMock, subscriptionMock, transportTimetable, transportMock, googleCalendarLive];

const isSearchable = (c: BaseConnector): c is SearchableConnector => c.capabilities.includes("searchable");
const isPayable = (c: BaseConnector): c is PayableConnector => c.capabilities.includes("payable");

/**
 * connectors: 연결 레지스트리, 호출 감싸기, 서비스 목록, 연결 계정 토큰
 * 있는 것: 레지스트리(`get`, `list`, `byCapability`), 호출 감싸기(시간 제한 8초와 중단 신호, `ConnectorError` -> `AppError`, 목 연결에는 `ctx.mock`),
 * 찾기와 견적과 접수(`search`, `getOffer`, `quote`, `place`, `status`, `cancel`). 모든 호출은 이 서비스를 지난다 (연결 패키지를 직접 부르지 않는다).
 * `GET /services`와 구글 연결 저장, 끊기, `account.deleted` 처리는 `connections.service.ts`에 있다. 구글 일정 읽기는 `readCalendar` (연결 핸들을 받아 부르는 한 길), 저장 토큰 꺼내기와 갱신은 `ConnectionsService.withConnection`. 아직 없는 것: `services` 표.
 * `place`는 결제 판정 뒤에만 부른다 (`PaidProof`는 서버 판정 결과, 이 서비스는 판정하지 않는다).
 */
@Injectable()
export class ConnectorsService {
  constructor(
    @Inject(MocksService) protected readonly mocks: MocksService,
    @Inject(NotificationsService) protected readonly notifications: NotificationsService,
    @Inject(JobsService) protected readonly jobs: JobsService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  list(): readonly BaseConnector[] {
    return REGISTERED;
  }

  /** 연결 하나. 없는 id는 OFFER_NOT_FOUND (모르는 서비스를 안다고 하지 않는다). */
  get(id: string): BaseConnector {
    const found = REGISTERED.find((c) => c.id === id);
    if (found === undefined) throw new AppError("OFFER_NOT_FOUND", "그런 서비스는 없다");
    return found;
  }

  byCapability(capability: "searchable"): SearchableConnector[];
  byCapability(capability: "payable"): PayableConnector[];
  byCapability(capability: Capability): BaseConnector[];
  byCapability(capability: Capability): BaseConnector[] {
    return REGISTERED.filter((c) => c.capabilities.includes(capability));
  }

  /**
   * 후보 찾기. `serviceId`가 없으면 그 종류(`input.kind`)를 맡은 찾기 연결 모두에 묻는다.
   * `input.recent`는 서버가 넘긴다 (LLM이 넣지 않는다, 호출한 쪽 책임).
   */
  async search(userId: string, input: SearchInput, options: { serviceId?: ServiceId } = {}): Promise<Candidate[]> {
    const targets =
      options.serviceId === undefined
        ? this.byCapability("searchable").filter((c) => c.kinds.includes(input.kind))
        : [this.searchable(options.serviceId)];
    const found: Candidate[] = [];
    for (const connector of targets) found.push(...(await this.call(userId, (ctx) => connector.search(input, ctx))));
    return found;
  }

  /**
   * 후보 하나의 자세한 내용. 열차 후보는 시간표가 좌석 등급과 값을 몰라, 열차를 맡은 결제 연결의 선택지(`offerOptions`)를 붙인다
   * (모델이 좌석 등급을 알아야 draft_errand를 부를 수 있다).
   */
  async getOffer(userId: string, serviceId: ServiceId, offerRef: string): Promise<Offer> {
    const offer = await this.rawOffer(userId, serviceId, offerRef);
    if (offer.train === undefined || offer.options !== undefined) return offer;
    // 결제하는 연결(search와 draft가 쓰는 payableFor)의 선택지를 붙인다: 값을 받는 쪽이 아는 값이다
    const payable = this.payableFor("train");
    const describe = payable.offerOptions?.bind(payable);
    if (describe === undefined) return offer;
    return { ...offer, options: await this.call(userId, (ctx) => describe(offerRef, ctx)) };
  }

  /** 연결 하나의 후보 그대로 (다른 연결이 `ctx.lookup`으로 부른다: 선택지를 붙이면 서로 불러 끝나지 않는다). */
  private rawOffer(userId: string, serviceId: ServiceId, offerRef: string): Promise<Offer> {
    const connector = this.searchable(serviceId);
    return this.call(userId, (ctx) => connector.getOffer(offerRef, ctx));
  }

  /**
   * 결제 연결 고르기. `serviceId`가 그 종류를 맡은 결제 연결이면 그것, 아니면(열차: 찾기는 `transport-timetable`, 결제는 `transport-mock`)
   * 그 종류를 맡은 결제 연결. 맡은 연결이 없으면 OFFER_NOT_FOUND.
   */
  payableFor(kind: ErrandKind, serviceId?: string): PayableConnector {
    const payable = this.byCapability("payable").filter((c) => c.kinds.includes(kind));
    const same = serviceId === undefined ? undefined : payable.find((c) => c.id === serviceId);
    const found = same ?? payable[0];
    if (found === undefined) throw new AppError("OFFER_NOT_FOUND", "이 심부름을 맡은 결제 서비스가 없다");
    return found;
  }

  /** 견적: 금액은 연결이 정한다 (LLM이 정하지 않는다). 다른 연결의 offerRef도 받는다 (`ctx.lookup`). */
  async quote(userId: string, serviceId: ServiceId, offerRef: string, params: QuoteParams): Promise<Quote> {
    const connector = this.payable(serviceId);
    return this.call(userId, (ctx) => connector.quote(offerRef, params, ctx));
  }

  /** 결제 전 자리 보류 (예약). 같은 `errandRef`와 견적은 연결이 같은 보류를 돌려준다. 보류가 없는 서비스는 SERVICE_UNAVAILABLE. */
  async hold(userId: string, serviceId: ServiceId, errandRef: string, quote: Quote): Promise<Hold> {
    const connector = this.payable(serviceId);
    if (connector.hold === undefined) throw new AppError("SERVICE_UNAVAILABLE", serviceId + "는 자리 보류가 없다");
    const hold = connector.hold.bind(connector);
    return this.call(userId, (ctx) => hold(errandRef, quote, ctx));
  }

  /** 결제 판정 뒤의 접수. 같은 `errandRef`로 다시 불러도 연결이 첫 결과를 돌려준다 (멱등). */
  async place(userId: string, serviceId: ServiceId, errandRef: string, quote: Quote, paid: PaidProof): Promise<Placement> {
    const connector = this.payable(serviceId);
    return this.call(userId, (ctx) => connector.place(errandRef, quote, paid, ctx));
  }

  async status(userId: string, serviceId: ServiceId, errandRef: string): Promise<ExternalStatus> {
    const connector = this.payable(serviceId);
    if (connector.status === undefined) throw new AppError("INTERNAL", serviceId + "는 진행 조회가 없다");
    const status = connector.status.bind(connector);
    return this.call(userId, (ctx) => status(errandRef, ctx));
  }

  async cancel(userId: string, serviceId: ServiceId, errandRef: string): Promise<CancelResult> {
    const connector = this.payable(serviceId);
    if (connector.cancel === undefined) throw new AppError("INTERNAL", serviceId + "는 취소가 없다");
    const cancel = connector.cancel.bind(connector);
    return this.call(userId, (ctx) => cancel(errandRef, ctx));
  }

  /**
   * 결제는 됐는데 연결에 접수 상태가 없는 심부름(접수가 실패했거나, 결제 뒤에 사용자가 그만둔 심부름)의 환불. 연결의 `cancel`은 접수 상태가 있어야 하므로
   * 이 경우는 목 가게 환불 포트(`mocks.refund`, 체인이 이미 환불됨이면 보내지 않는다)로 직접 한다. 목 서비스만: 실제 서비스는 서비스가 스스로 환불한다 (stop-and-refund.md).
   * 받는 곳은 컨트랙트가 원래 결제한 지갑으로 고정한다 (이 코드가 정하지 않는다).
   */
  async refundUnplaced(serviceId: ServiceId, errandRef: string): Promise<void> {
    this.payable(serviceId);
    const mock = MockServiceId.safeParse(serviceId);
    if (!mock.success) throw new AppError("SERVICE_UNAVAILABLE", serviceId + "는 서버가 환불을 부를 수 없다");
    try {
      await this.mocks.refund(mock.data, errandRef);
    } catch (error) {
      throw toAppError(error);
    }
  }

  /**
   * 일정 읽기 (구글 캘린더, 읽기 전용). 사용자 연결 토큰(`connection`)은 `ConnectionsService.withConnection`이 풀어서 갱신한 것을 받는다
   * (이 서비스는 토큰을 저장하거나 로그에 내지 않는다). 구글이 거절하면 `CONNECTION_EXPIRED`.
   */
  async readCalendar(userId: string, range: { fromMs: number; toMs: number }, connection: ConnectionHandle): Promise<CalendarItem[]> {
    const connector = this.get("google-calendar") as DataSourceConnector<CalendarItem>;
    return this.call(userId, (ctx) => connector.read(range, ctx), connection);
  }

  /**
   * 일정 만들기 (구글 캘린더 events.insert). 사용자가 확인 카드를 누른 뒤 writes 모듈만 부른다 (모델 도구는 이 길이 없다).
   * 한 번만 부르고 다시 부르지 않는다. 8초 안에 못 받으면 보냈는지 모르므로 던지지 않고 `unknown`으로 돌려준다 (구글 응답 쪽 시간 제한은 이보다 짧다).
   */
  async createCalendarEvent(userId: string, draft: CalendarEventDraft, connection: ConnectionHandle): Promise<InsertOutcome> {
    try {
      return await this.call(userId, (ctx) => googleCalendarWriter({ connection, draft, signal: ctx.signal }), connection);
    } catch (error) {
      if (error instanceof AppError && error.code === "SERVICE_UNAVAILABLE") return { kind: "unknown" };
      throw error;
    }
  }

  private searchable(id: string): SearchableConnector {
    const c = this.get(id);
    if (!isSearchable(c)) throw new AppError("OFFER_NOT_FOUND", id + "는 찾기 서비스가 아니다");
    return c;
  }

  private payable(id: string): PayableConnector {
    const c = this.get(id);
    if (!isPayable(c)) throw new AppError("OFFER_NOT_FOUND", id + "는 결제 서비스가 아니다");
    return c;
  }

  /** 연결 호출 감싸기: 목 포트, 다른 연결 찾기, 8초 시간 제한과 중단 신호, 오류를 AppError로. 자동으로 다시 부르지 않는다. */
  private async call<T>(userId: string, fn: (ctx: ConnectorCtx) => Promise<T>, connection?: ConnectionHandle): Promise<T> {
    const controller = new AbortController();
    const ctx: ConnectorCtx = {
      userId,
      now: new Date(this.clock.nowMs()),
      signal: controller.signal,
      mock: this.mocks,
      lookup: { get: (serviceId, offerRef) => this.rawOffer(userId, serviceId, offerRef) },
      ...(connection === undefined ? {} : { connection }),
    };
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new ConnectorError("UNAVAILABLE", "연결이 시간 안에 답하지 않았다"));
      }, CONNECTOR_TIMEOUT_MS);
    });
    try {
      return await Promise.race([fn(ctx), timeout]);
    } catch (error) {
      throw toAppError(error);
    } finally {
      clearTimeout(timer);
    }
  }
}

function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  if (error instanceof ConnectorError) return new AppError(codeForConnectorError(error.code), error.message);
  // 연결이 모르는 오류를 던졌다 (모양이 안 맞는 저장소 값 등). 원인 글은 사용자에게 가지 않는다
  return new AppError("INTERNAL", "연결 호출 중 알 수 없는 오류");
}
