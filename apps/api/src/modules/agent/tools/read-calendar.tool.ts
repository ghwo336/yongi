import { parseKstDate } from "@yongi/connectors";
import { AppError, kstDayStartMs } from "@yongi/shared";
import { z } from "zod";
import { kstText } from "./format";
import { defineTool, wrapData } from "./tool";
import type { ToolDeps } from "./tool";

const DAY_MS = 24 * 60 * 60 * 1000;
/** 한 번에 보는 기간 상한 (google-calendar.md: 앞으로 7일). */
const MAX_RANGE_DAYS = 7;
const KST_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * 연결된 구글 캘린더의 기간 일정 (읽기 전용, 돈과 전화 없음). 모델에 가는 칸은 제목, 시작과 끝(KST), 장소, 참석자 수뿐이다
 * (참석자 이메일과 이름, 설명, 첨부, 회의 링크는 커넥터가 받지도 않는다). 제목과 장소는 남이 초대로 쓴 글일 수 있어 `<data source=...>`로 감싼다 (Y-26).
 * 일정 원문은 저장하지 않는다. 연결이 없거나 만료면 오류가 아니라 모델이 사용자에게 전할 수 있는 결과로 돌려준다.
 */
export function readCalendarTool(deps: ToolDeps) {
  return defineTool({
    name: "read_calendar",
    description:
      "사용자의 구글 캘린더 일정을 읽는다 (읽기만). 기본은 지금부터 7일. 날짜를 주면 그 기간(한국 날짜, 최대 7일). 제목, 시각, 장소, 참석자 수만 나온다. 연결이 없거나 만료면 status로 알려 주니 그대로 사용자에게 전한다.",
    input: z.object({
      fromDate: z.string().regex(KST_DATE).optional().describe("시작 날짜(한국) YYYY-MM-DD. 없으면 지금부터"),
      toDate: z.string().regex(KST_DATE).optional().describe("끝 날짜(한국, 그 날 포함) YYYY-MM-DD. 없으면 시작부터 7일"),
    }),
    emitsCard: false,
    async run(args, ctx) {
      const today = kstDayStartMs(ctx.nowMs);
      const parsedFrom = args.fromDate === undefined ? undefined : parseKstDate(args.fromDate);
      if (args.fromDate !== undefined && parsedFrom === undefined) throw new AppError("VALIDATION", "날짜가 맞지 않는다 (YYYY-MM-DD)");
      // 지난 날짜는 오늘로 (앞으로의 일정만 본다), 오늘부터 7일보다 먼 날짜는 거절한다
      if (parsedFrom !== undefined && parsedFrom > today + MAX_RANGE_DAYS * DAY_MS) throw new AppError("VALIDATION", "오늘부터 7일 안의 날짜만 볼 수 있다");
      const from = args.fromDate === undefined ? ctx.nowMs : parsedFrom === undefined ? undefined : Math.max(parsedFrom, today);
      const to = args.toDate === undefined ? undefined : parseKstDate(args.toDate);
      if (from === undefined || (args.toDate !== undefined && to === undefined)) throw new AppError("VALIDATION", "날짜가 맞지 않는다 (YYYY-MM-DD)");
      const toMs = Math.min(to === undefined ? from + MAX_RANGE_DAYS * DAY_MS : to + DAY_MS, from + MAX_RANGE_DAYS * DAY_MS);
      if (!(from < toMs)) throw new AppError("VALIDATION", "끝 날짜가 시작보다 앞이다");
      const reading = await deps.calendar.read(ctx.userId, { fromMs: from, toMs });
      if (reading.status === "not_connected") {
        return { result: { status: "not_connected", message: "구글 캘린더가 연결돼 있지 않다. 연결된 서비스 화면에서 구글 캘린더를 연결하면 일정을 볼 수 있다고 사용자에게 알린다. 일정을 지어내지 않는다." } };
      }
      if (reading.status === "expired") {
        return { result: { status: "expired", message: "구글 캘린더 연결이 끊겼다 (만료나 권한 철회). 연결된 서비스 화면에서 다시 연결해야 한다고 사용자에게 알린다. 일정을 지어내지 않는다." } };
      }
      const events = reading.items.map((e) => ({
        title: wrapData(e.title),
        start: kstText(e.startMs),
        end: kstText(e.endMs),
        ...(e.location === undefined ? {} : { location: wrapData(e.location) }),
        attendeeCount: e.attendeeCount,
      }));
      return {
        result: {
          status: "ok",
          from: kstText(from),
          to: kstText(toMs - 1),
          count: events.length,
          events,
          ...(events.length === 0 ? { message: "이 기간에 일정이 없다" } : {}),
        },
      };
    },
  });
}
