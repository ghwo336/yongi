// transport-timetable: 열차 시간표 조회 (SERVICE.md). 조회 전용, 결제 없음, 체인 서비스 id 없음.
import { ConnectorError } from "../core/errors";
import { applyLimit, ext, guard } from "../core/helpers";
import { formatKstHm, formatKstYmd, parseKstDate, parseKstTime } from "../core/kst";
import type { BaseConnector, Candidate, ConnectorCtx, Offer, SearchableConnector, SearchInput } from "../core/types";
import { TrainRowSchema, fixtureTimetableSource } from "./source";
import type { TimetableSource, TrainRow } from "./source";

const ID = "transport-timetable" as const;
/** 모든 외부 호출의 시간 제한 (interface.md MUST: 기본 8초). */
export const TIMETABLE_TIMEOUT_MS = 8000;

const REF_RE = /^t:([^:]+):([^:]+):(\d{4}-\d{2}-\d{2}):(\d{4})$/;

export function timetableOfferRef(row: TrainRow): string {
  return "t:" + row.depStation + ":" + row.arrStation + ":" + formatKstYmd(row.depAtMs) + ":" + formatKstHm(row.depAtMs).replace(":", "");
}

function candidateOf(row: TrainRow): Candidate {
  return {
    serviceId: ID,
    offerRef: timetableOfferRef(row),
    title: ext(ID, row.depStation + " " + formatKstHm(row.depAtMs) + " 출발, " + row.arrStation + " " + formatKstHm(row.arrAtMs) + " 도착"),
    sub: ext(ID, row.trainType),
    available: true,
    startAtMs: row.depAtMs,
    train: {
      depStation: row.depStation,
      arrStation: row.arrStation,
      depAtMs: row.depAtMs,
      arrAtMs: row.arrAtMs,
      trainType: row.trainType,
    },
    fields: {
      depStation: ext(ID, row.depStation),
      arrStation: ext(ID, row.arrStation),
      depTime: ext(ID, formatKstHm(row.depAtMs)),
      arrTime: ext(ID, formatKstHm(row.arrAtMs)),
      trainType: ext(ID, row.trainType),
    },
  };
}

export function createTransportTimetable(source: TimetableSource): SearchableConnector & BaseConnector {
  async function fetchRows(depStation: string, arrStation: string, date: string, ctx: ConnectorCtx): Promise<TrainRow[]> {
    guard(ctx);
    const dayStartMs = parseKstDate(date);
    if (dayStartMs === undefined) throw new ConnectorError("NOT_FOUND", "날짜 형식이 맞지 않는다");
    const signal = AbortSignal.any([ctx.signal, AbortSignal.timeout(TIMETABLE_TIMEOUT_MS)]);
    let rows: unknown[];
    try {
      rows = await source.list({ depStation, arrStation, dayStartMs }, signal);
    } catch (e) {
      if (e instanceof ConnectorError) throw e;
      throw new ConnectorError("UNAVAILABLE", "시간표를 가져오지 못했다");
    }
    const parsed = rows.map((r) => TrainRowSchema.safeParse(r));
    // 소스 응답이 모양을 어기면 일부만 쓰지 않고 실패로 본다
    if (parsed.some((p) => !p.success)) throw new ConnectorError("UNAVAILABLE", "시간표 응답이 계약과 다르다");
    return parsed.flatMap((p) => (p.success ? [p.data] : [])).sort((a, b) => a.depAtMs - b.depAtMs);
  }

  return {
    id: ID,
    kinds: ["train"],
    capabilities: ["searchable"],

    async search(input: SearchInput, ctx: ConnectorCtx): Promise<Candidate[]> {
      guard(ctx);
      if (input.kind !== "train") return [];
      const { depStation, arrStation, date, time, arriveBy } = input.constraints;
      // 빠진 칸은 에이전트가 사용자에게 묻는다 (needs_info). 연결은 빈 목록을 준다
      if (!depStation || !arrStation || !date) return [];
      const minDepOfDay = parseKstTime(time);
      const maxArrOfDay = parseKstTime(arriveBy);
      const dayStartMs = parseKstDate(date);
      const rows = (await fetchRows(depStation, arrStation, date, ctx)).filter((r) => {
        if (dayStartMs === undefined) return false;
        if (minDepOfDay !== undefined && r.depAtMs - dayStartMs < minDepOfDay) return false;
        if (maxArrOfDay !== undefined && r.arrAtMs - dayStartMs > maxArrOfDay) return false;
        return true;
      });
      return applyLimit(rows.map(candidateOf), input.limit);
    },

    async getOffer(offerRef: string, ctx: ConnectorCtx): Promise<Offer> {
      const m = REF_RE.exec(offerRef);
      if (!m) throw new ConnectorError("NOT_FOUND", "열차 offerRef가 아니다");
      const [, dep, arr, date, hm] = m;
      const rows = await fetchRows(dep ?? "", arr ?? "", date ?? "", ctx);
      const row = rows.find((r) => formatKstHm(r.depAtMs).replace(":", "") === hm);
      if (!row) throw new ConnectorError("NOT_FOUND", "그 열차가 없다");
      return candidateOf(row);
    },
  };
}

export const transportTimetable = createTransportTimetable(fixtureTimetableSource);
export type { TimetableSource, TrainRow } from "./source";
export { fixtureTimetableSource, unconfiguredTimetableSource } from "./source";
