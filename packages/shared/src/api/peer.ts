import { z } from "zod";
import { PeerTemplateId, Species } from "../domain/status";

/**
 * 용이끼리 탭 (Y-36, DR-88, docs/wiki/product/peer.md "용이끼리 탭"). 읽기 전용: 이 탭에서는 돈도, 상대 용이에게 직접 말하는 길도 없다.
 * 상대에게 보이는 것은 용이 이름과 종뿐이다 (실명, 번호, 지갑, 상대 user id 없음). 숨기는 값(최저가, 최고가)은 어떤 칸에도 없다:
 * 요약 줄은 템플릿 모듈이 `{ label, value }` 글로만 준다 (값을 숨기는 일은 템플릿 모듈 안에서 끝난다).
 */

/**
 * 이야기 상태 = 목록 줄 꼬리표 하나 (DR-93, 2026-12-09c 2절 표). "거래했어요" 하나로 묶지 않는다.
 * 진행 중 탭: talking 이야기 중, haggling 흥정 중 (DR-109, 이야기 중과 같은 모양, 같은 묶음), needs_you 내 확인 필요 (꽃색은 이것만), trading 거래 중 (돈 맡김, 건넴, 받음), checking 확인 중 (문제 신고).
 * 끝남 탭: sold 팔았어요 / bought 샀어요 (내가 판 쪽, 산 쪽), mismatch 안 맞았어요 (값이나 조건이 안 맞음), closed 이야기가 끝났어요 (기한 지남, 한쪽이 그만), refunded 환불됐어요 (환불로 끝난 거래, DR-97).
 */
export const PeerThreadStatusSchema = z.enum(["talking", "haggling", "needs_you", "trading", "checking", "sold", "bought", "mismatch", "closed", "refunded"]);
export type PeerThreadStatus = z.infer<typeof PeerThreadStatusSchema>;

/** 끝남 탭에 가는 상태. 나머지는 진행 중 탭. */
export const PEER_DONE_STATUSES = ["sold", "bought", "mismatch", "closed", "refunded"] as const satisfies readonly PeerThreadStatus[];
export function isPeerDone(status: PeerThreadStatus): boolean {
  return (PEER_DONE_STATUSES as readonly string[]).includes(status);
}

/** 목록 탭: live = 진행 중 (talking, needs_you, trading, checking), done = 끝남 (sold, bought, mismatch, closed) */
export const PeerListTabSchema = z.enum(["live", "done"]);
export type PeerListTab = z.infer<typeof PeerListTabSchema>;

export const PeerMessageViewSchema = z.object({
  id: z.string().min(1),
  /** mine: 내 용이, theirs: 상대 용이, system: 시스템 줄 ("가격이 맞았어요") */
  from: z.enum(["mine", "theirs", "system"]),
  text: z.string(),
  atMs: z.number().int().nonnegative(),
  /** "오늘", "어제", "12월 5일" (서버가 한국 시간으로 센다) */
  dayLabel: z.string(),
  /** 흥정 제시가 칩 (DR-109): 말풍선 안 아래. past면 같은 쪽의 새 제시가 왔거나 다른 값으로 맞췄다 (투명도 0.5). 값은 서버 글 */
  offer: z.object({ price: z.string().min(1), past: z.literal(true).optional() }).optional(),
  /** 시스템 줄 모양 (DR-109, DR-111): check good "받아들였어요", clock "확인 시간 ... 끝났어요". 없으면 회색 글만 */
  icon: z.enum(["check", "clock"]).optional(),
  tone: z.literal("good").optional(),
  /** 이 시스템 줄이 이야기의 끝 줄이다 (기한 지남, 내림): 앱이 맨 아래 "이야기가 끝났어요 · 날짜" 줄을 따로 붙이지 않는다 */
  ends: z.literal(true).optional(),
});
export type PeerMessageView = z.infer<typeof PeerMessageViewSchema>;

export const PeerThreadViewSchema = z.object({
  id: z.string().min(1),
  /** 내 쪽 심부름 (확인하러 가기, 말하기가 이 심부름으로 간다) */
  errandId: z.string().min(1),
  /** 템플릿 id */
  kind: PeerTemplateId,
  /** "중고 · 파는 중", 환불로 끝나면 "중고 · 환불됨", 거래가 끝나면 "중고 · 팔았음", "중고 · 샀음", 값이 안 맞으면 "중고 · 안 맞음", 기한이나 그만이면 "중고 · 이야기 끝" (DR-104) */
  kindLabel: z.string(),
  /** 템플릿이 정한 내 역할 이름 (중고: buyer, seller) */
  role: z.string().min(1),
  theirs: z.object({ name: z.string(), species: Species }),
  /** 목록 줄 제목: 물건 이름 + " · {만날 곳}" (만날 곳이 없으면 이름만) */
  title: z.string(),
  /** 아직 말이 없으면 없다 */
  lastMessage: z
    .object({
      from: z.enum(["mine", "theirs", "system"]),
      text: z.string(),
      atMs: z.number().int().nonnegative(),
      /** 흥정 말이면 그 제시가 ("{용이}: {말} · {가격}", DR-109) */
      offer: z.object({ price: z.string().min(1) }).optional(),
    })
    .optional(),
  /** 끝남 탭 마지막 말 자리에 대신 쓰는 까닭 (DR-111 "이대로 팔래를 2시간 안에 안 눌러서 끝났어요"). 없으면 마지막 말 */
  endReason: z.string().min(1).optional(),
  status: PeerThreadStatusSchema,
  updatedAtMs: z.number().int().nonnegative(),
  /** 하루 지난 줄의 때 글 ("12월 5일", 해가 다르면 연도 포함). 하루 안이면 앱이 "방금", "3분 전"으로 센다 */
  dateLabel: z.string(),
});
export type PeerThreadView = z.infer<typeof PeerThreadViewSchema>;

/** 이야기 화면 맨 위 요약 칸. 새 템플릿은 화면을 새로 그리지 않고 `lines`만 바꾼다 */
export const PeerSummaryViewSchema = z.object({
  title: z.string(),
  photoUrl: z.string().min(1).optional(),
  /** "중고 · 내가 파는 중" */
  tag: z.string(),
  /** 1~4줄 */
  lines: z.array(z.object({ label: z.string(), value: z.string() })).min(1).max(4),
  /** "내 최저가는 상대 용이에게 보이지 않아요" (글만) */
  privateNote: z.string().optional(),
});
export type PeerSummaryView = z.infer<typeof PeerSummaryViewSchema>;

export const PeerThreadDetailSchema = z.object({
  thread: PeerThreadViewSchema,
  summary: PeerSummaryViewSchema,
  /** 오래된 것부터 */
  messages: z.array(PeerMessageViewSchema),
});
export type PeerThreadDetail = z.infer<typeof PeerThreadDetailSchema>;

/**
 * 상대 찾는 중 줄 (DR-111): 올려 둔 매물, 걸어 둔 구하기 중 아직 짝이 없는 것 (이야기가 없다). 진행 중 탭 맨 아래 묶음 "상대 찾는 중".
 * 누르면 그 심부름 상세. 글은 서버가 쓴다 ("중고 팔기 · 40,000원", "중고 구하기 · 30만 원까지", "2일째").
 */
export const PeerWaitingViewSchema = z.object({
  errandId: z.string().min(1),
  kind: z.enum(["sell", "buy"]),
  title: z.string(),
  sub: z.string(),
  daysLabel: z.string(),
  /** 매물 사진 한 장 (구하기는 없다: search 아이콘 상자) */
  photoUrl: z.string().min(1).optional(),
  updatedAtMs: z.number().int().nonnegative(),
});
export type PeerWaitingView = z.infer<typeof PeerWaitingViewSchema>;

export const PeerThreadsQuerySchema = z.object({ status: PeerListTabSchema.optional(), cursor: z.string().min(1).optional() });
export const PeerThreadsResponseSchema = z.object({
  threads: z.array(PeerThreadViewSchema),
  /** 진행 중에 내 확인 필요가 하나라도 있나 (어느 탭을 불러도 같은 값, 메뉴바 점) */
  needsYou: z.boolean(),
  nextCursor: z.string().min(1).optional(),
  /** 진행 중 탭 첫 쪽에만: 상대 찾는 중 줄 (DR-111). 옛 서버에는 없다 */
  waiting: z.array(PeerWaitingViewSchema).optional(),
});
export type PeerThreadsResponse = z.infer<typeof PeerThreadsResponseSchema>;

/**
 * SSE `GET /peer/stream` 프레임의 data. 말 하나가 쌓였거나(message) 이야기 상태가 바뀌었다(status).
 * 둘 다 올 수 있다. 앱은 목록과 이야기 화면의 캐시를 고친다. 저장하는 사건이 아니라 이어받기(Last-Event-ID)는 없고, 연결이 다시 붙으면 앱이 GET으로 메운다.
 */
export const PeerEventSchema = z
  .object({
    threadId: z.string().min(1),
    message: PeerMessageViewSchema.optional(),
    status: PeerThreadStatusSchema.optional(),
  })
  .refine((e) => e.message !== undefined || e.status !== undefined, { message: "말이나 상태가 있어야 한다" });
export type PeerEvent = z.infer<typeof PeerEventSchema>;
