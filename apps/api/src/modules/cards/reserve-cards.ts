import type { ConfirmCard, FactLine } from "@yongi/shared";
import { AppError, formatKstDate, formatWon, kstWeekdayName, withParticle } from "@yongi/shared";

/**
 * 예약 카드 글 (Main, ReserveOptions, ReserveNoSeat 보드 글 그대로). 숫자와 이름은 서버가 연결의 검색, 견적 결과에서 받아 넣는다 (LLM 글이 들어가지 않는다).
 */

/**
 * 시간 글: "12월 4일 금요일 저녁 7시", 30분이면 "저녁 7시 30분" (Main, ReserveNoSeat 보드의 모양). KST.
 * 보드에 있는 시간대 이름은 "저녁"(19시)뿐이다: 18시 이후만 "저녁"을 붙이고, 나머지는 시간대 이름 없이 시각만 24시간으로 쓴다 (없는 글을 지어내지 않는다).
 */
export function reservationWhenText(startAtMs: number): string {
  return formatKstDate(startAtMs) + " " + kstWeekdayName(startAtMs) + "요일 " + clockPart(startAtMs);
}

/** 상세 "방문" 단계의 글: "12월 4일 저녁 7시" (Detail 보드, 요일 없음). */
export function reservationVisitText(startAtMs: number): string {
  return formatKstDate(startAtMs) + " " + clockPart(startAtMs);
}

function clockPart(startAtMs: number): string {
  const kst = new Date(startAtMs + 9 * 3_600_000);
  const hour = kst.getUTCHours();
  const minute = kst.getUTCMinutes();
  const evening = hour >= 18;
  const shown = evening ? (hour % 12 === 0 ? 12 : hour % 12) : hour;
  return (evening ? "저녁 " : "") + String(shown) + "시" + (minute === 0 ? "" : " " + String(minute) + "분");
}

/** 예약 확인 카드 (Main 보드): 가게, 날짜와 시간과 인원, 보증금. 취소 기한 줄은 보드에 없다. */
export function reservationPayCard(input: { errandId: string; shopName: string; startAtMs: number; partySize: number; depositAokrw: bigint; token: string; expiresAtMs: number; serviceName: string; withinPermission: boolean }): ConfirmCard {
  const lines: FactLine[] = [
    { label: reservationWhenText(input.startAtMs) + ", " + String(input.partySize) + "명", value: "" },
    { label: "보증금", value: formatWon(input.depositAokrw), tone: "strong" },
  ];
  return {
    errandId: input.errandId,
    action: "pay",
    variant: "pay",
    say: input.shopName + "에 자리 있어용. 보증금 들고 다녀올까용?",
    lines,
    notes: input.withinPermission ? [{ icon: "shield", text: input.serviceName + " 권한 안이에요", chain: true }] : [],
    primary: { label: "다녀와", action: { do: "confirm" } },
    secondary: { label: "바꿀래", action: { do: "focus" } },
    consentToken: input.token,
    expiresAtMs: input.expiresAtMs,
  };
}

export type ReserveCandidate = { id: string; shopName: string; whenText: string; seatText: string; depositAokrw: bigint };

/** 후보 목록 카드 (ReserveOptions 보드): 토큰 없음, 돈은 아직 안 나간다. 고르면 `pick`, 줄 글은 "{가게}로 해 줘". */
export function reserveOptionsCard(input: { errandId: string; areaText: string; candidates: readonly ReserveCandidate[] }): ConfirmCard {
  // 보증금 0원 가게는 고를 수 없게 뺀다: 0원 결제는 ErrandRouter가 되돌려서 아직 열리지 않았다 (Q-69, 보기만 하는 줄은 보드에 없다). 호출한 쪽이 뺀 것을 알려야 한다
  const candidates = input.candidates.filter((c) => c.depositAokrw > 0n);
  if (candidates.length === 0) throw new AppError("VALIDATION", "고를 수 있는 후보가 없다 (보증금 0원 가게는 아직 열리지 않았다, Q-69)");
  return {
    errandId: input.errandId,
    action: "none",
    variant: "suggest",
    say: input.areaText + " " + countText(candidates.length) + " 찾았어용. 어디로 할까용?",
    lines: [],
    notes: [],
    options: candidates.map((c) => ({
      id: c.id,
      icon: "reserve" as const,
      title: c.shopName,
      sub: c.whenText + ", " + c.seatText,
      strong: c.depositAokrw === 0n ? "보증금 없음" : "보증금 " + formatWon(c.depositAokrw),
      button: { label: c.shopName, action: { do: "pick" as const, optionId: c.id, text: c.shopName + "로 해 줘" } },
    })),
    secondary: { label: "다른 데 찾아 줘", action: { do: "send", text: "다른 데 찾아 줘" } },
  };
}

function countText(n: number): string {
  return n === 3 ? "세 곳" : n === 2 ? "두 곳" : n === 1 ? "한 곳" : String(n) + "곳";
}

/** 자리 없음 대안 카드 (ReserveNoSeat 보드): 원한 시간은 없고 되는 시간이 있다. 이 카드가 이 결제의 한 번 확인이다. */
export function reserveNoSeatCard(input: { errandId: string; wantedHourText: string; altHourText: string; altStartAtMs: number; partySize: number; depositAokrw: bigint; token: string; expiresAtMs: number; serviceName: string; withinPermission: boolean }): ConfirmCard {
  return {
    errandId: input.errandId,
    action: "pay",
    variant: "pay",
    say: withParticle(input.wantedHourText, "은/는") + " 자리가 없고 " + withParticle(input.altHourText, "은/는") + " 돼용. " + withParticle(input.altHourText, "으로/로") + " 잡을까용?",
    lines: [
      { label: "시간", value: reservationWhenText(input.altStartAtMs) },
      { label: "인원", value: String(input.partySize) + "명", divider: false },
      { label: "보증금", value: formatWon(input.depositAokrw), tone: "strong", divider: true },
    ],
    notes: input.withinPermission ? [{ icon: "shield", text: input.serviceName + " 권한 안이에요", chain: true }] : [],
    primary: { label: withParticle(input.altHourText, "으로/로") + " 해", action: { do: "confirm" } },
    secondary: { label: "다른 데 찾아 줘", action: { do: "send", text: "다른 데 찾아 줘" } },
    consentToken: input.token,
    expiresAtMs: input.expiresAtMs,
  };
}
