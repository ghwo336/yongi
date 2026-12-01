// 시간표 소스 포트. 실제 공개 시간표 API(스파이크 K1, 제공 기관과 약관 미확인)는 아직 없다.
// 소스가 정해지면 이 인터페이스를 구현하는 client.ts를 더한다. 소스가 주는 값은 외부 입력이라 zod로 확인한다.
import { z } from "zod";

import raw from "./fixtures/trains.json";
import { ConnectorError } from "../core/errors";
import { parseKstTime } from "../core/kst";

export const TrainRowSchema = z.object({
  depStation: z.string().min(1),
  arrStation: z.string().min(1),
  trainType: z.string().min(1),
  depAtMs: z.number().int().positive(),
  arrAtMs: z.number().int().positive(),
});
export type TrainRow = z.infer<typeof TrainRowSchema>;

export type TimetableQuery = { depStation: string; arrStation: string; dayStartMs: number };

export interface TimetableSource {
  list(query: TimetableQuery, signal: AbortSignal): Promise<unknown[]>;
}

const FixtureFileSchema = z.object({
  trains: z.array(
    z.object({
      depStation: z.string().min(1),
      arrStation: z.string().min(1),
      trainType: z.string().min(1),
      dep: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
      arr: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    }),
  ),
});
const FIXTURE_TRAINS = FixtureFileSchema.parse(raw).trains;

/** 녹화한 목 시간표: 어느 날짜든 같은 시각표를 그 날로 옮겨 준다. 실제 시간표가 아니다. */
export const fixtureTimetableSource: TimetableSource = {
  list(query) {
    const rows = FIXTURE_TRAINS.filter((t) => t.depStation === query.depStation && t.arrStation === query.arrStation).map((t) => ({
      depStation: t.depStation,
      arrStation: t.arrStation,
      trainType: t.trainType,
      depAtMs: query.dayStartMs + (parseKstTime(t.dep) ?? 0),
      arrAtMs: query.dayStartMs + (parseKstTime(t.arr) ?? 0),
    }));
    return Promise.resolve(rows);
  },
};

/** 소스를 설정하지 않은 상태 (키 없음). 부르면 UNAVAILABLE로 거절한다. */
export const unconfiguredTimetableSource: TimetableSource = {
  list() {
    return Promise.reject(new ConnectorError("UNAVAILABLE", "시간표 소스가 설정되지 않았다 (스파이크 K1)"));
  },
};

