import type { Offer } from "@yongi/connectors";
import type { OptionDetail } from "@yongi/shared";
import { formatWon, kstParts, kstWeekdayName, withParticle } from "@yongi/shared";
import { trainHm } from "./train-cards";

/**
 * 후보 줄의 세부 시트 글 (ReserveDetail, TrainDetail 보드, DR-63). 연결이 지금 알려 준 값만 쓰고, 연결이 모르는 것(열차 정차 역, 남은 자리 수,
 * 식당 상차림비, 걸어서 걸리는 길)은 줄을 만들지 않는다 (없는 값을 지어내지 않는다). 돈은 연결의 bigint를 `formatWon`으로만 글로 쓴다.
 * 시트의 버튼은 후보 줄과 같은 `pick`이라 돈은 여기서 나가지 않는다 (확인 카드가 유일한 입구).
 */

/** "7:00" (12시간 시계, 시안 ReserveDetail "금 7:00 · 7:30"). */
function slotClock(ms: number): string {
  const p = kstParts(ms);
  return String(p.hour % 12 === 0 ? 12 : p.hour % 12) + ":" + String(p.minute).padStart(2, "0");
}

/**
 * 식당 세부. `pickText`는 후보 줄이 보내는 글(말풍선)과 같고, 시간대를 고르지 않는 단추(`button`)가 쓴다. 후보 카드가 보증금 0원을 빼므로 보증금은 늘 있다.
 * 연결이 시각을 아는 빈 시간대는 `slots`로 준다 (시안 ReserveDetail: 고르면 "{시각}로 예약하기"). 처음 고른 시간은 후보가 가진 시각(`candidateStartAtMs`), 그 시각이 없으면 첫 시간대.
 * 시간대 id는 연결의 선택지 id이고, 서버가 고르는 때 그 시간대의 시각과 자리를 다시 읽는다 (여기 시각은 글일 뿐 견적에 쓰이지 않는다).
 */
export function reserveDetail(input: { title: string; offer: Offer; optionId: string; pickText: string; candidateStartAtMs?: number }): OptionDetail {
  const { offer } = input;
  const open = (offer.options ?? []).filter((o) => o.available && o.startAtMs !== undefined);
  const first = open[0]?.startAtMs;
  const area = offer.fields["area"];
  const cancel = offer.fields["cancelPolicy"];
  const slots = open.map((o) => {
    const clock = slotClock(o.startAtMs ?? 0);
    return {
      id: o.id,
      label: clock,
      button: {
        // 시안 글은 "7:00로 예약하기" (시각 뒤 조사는 늘 "로"): 시각 글 끝 숫자에 받침 규칙을 쓰지 않는다
        label: clock + "로 예약하기",
        action: { do: "pick" as const, optionId: input.optionId, text: input.title + " " + clock + "로 해 줘", slot: o.id },
      },
    };
  });
  const chosen = open.find((o) => o.startAtMs === input.candidateStartAtMs)?.id ?? open[0]?.id;
  // 시각을 아는 빈 시간대가 없으면 고르기 없이 연결이 준 글만 줄로 쓴다 (없는 값을 지어내지 않는다)
  const anyOpen = (offer.options ?? []).filter((o) => o.available);
  const rows = [
    ...(slots.length > 0 ? [] : [{ label: "빈 시간", value: anyOpen.length === 0 ? "없음" : anyOpen.map((o) => o.label.text).join(" · "), tone: "strong" as const }]),
    ...(offer.priceAokrw === undefined ? [] : [{ label: "보증금", value: formatWon(offer.priceAokrw), tone: "strong" as const }]),
    ...(typeof cancel === "object" ? [{ label: "취소", value: cancel.text, tone: "strong" as const }] : []),
  ];
  return {
    kind: "reserve",
    title: input.title,
    ...(typeof area === "object" ? { sub: area.text + " 근처" } : {}),
    rows,
    button: { label: "이 가게로 정하기", action: { do: "pick", optionId: input.optionId, text: input.pickText } },
    ...(slots.length === 0 || first === undefined ? {} : { slotsLabel: kstWeekdayName(first) + "요일 빈 시간", slots, ...(chosen === undefined ? {} : { chosen }) }),
  };
}

/** "2시간 40분", "1시간", "40분". */
export function durationText(depAtMs: number, arrAtMs: number): string {
  const minutes = Math.max(0, Math.round((arrAtMs - depAtMs) / 60_000));
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [h > 0 ? String(h) + "시간" : "", m > 0 || h === 0 ? String(m) + "분" : ""].filter((x) => x !== "").join(" ");
}

/**
 * 열차 세부. 등급은 연결이 준 순서대로, 처음 고른 등급은 가장 싼 자리 (지금까지 고르기가 정하던 값). 값 글은 한 장 값.
 * 버튼 값은 확인 카드와 같게 장수(`seatCount`)를 곱한 합계다 (장수를 모르면 값을 쓰지 않는다). 연결은 남은 자리 수를 모르므로 안 팔면 "매진"만 쓴다.
 */
export function trainDetail(input: { offer: Offer; optionId: string; seatCount?: number }): OptionDetail | undefined {
  const { train, options } = input.offer;
  if (train === undefined) return undefined;
  const hm = trainHm(train.depAtMs);
  const choices = (options ?? []).flatMap((o) => {
    if (o.priceAokrw === undefined) return [];
    const label = o.label.text;
    return [
      {
        id: o.id,
        label,
        price: formatWon(o.priceAokrw),
        ...(o.available ? {} : { note: "매진" }),
        available: o.available,
        button: {
          label: withParticle(label, "으로/로") + " 정하기" + (input.seatCount === undefined ? "" : " · " + formatWon(o.priceAokrw * BigInt(input.seatCount))),
          action: { do: "pick" as const, optionId: input.optionId, text: hm + " 열차 " + withParticle(label, "으로/로") + " 해 줘", seatClass: o.id },
        },
      },
    ];
  });
  const cheapest = (options ?? []).filter((o) => o.available && o.priceAokrw !== undefined).reduce<{ id: string; price: bigint } | undefined>((best, o) => (best === undefined || (o.priceAokrw ?? 0n) < best.price ? { id: o.id, price: o.priceAokrw ?? 0n } : best), undefined);
  return {
    kind: "train",
    title: train.trainType,
    sub: kstWeekdayName(train.depAtMs) + "요일 " + hm + " → " + trainHm(train.arrAtMs),
    rows: [{ label: "소요", value: durationText(train.depAtMs, train.arrAtMs), tone: "strong" }],
    choices,
    ...(cheapest === undefined ? {} : { chosen: cheapest.id }),
  };
}

/**
 * 주문 옵션 시트 (OrderDetail 보드, DR-70). 연결이 지금 알려 준 메뉴와 옵션 값만 쓴다. `baseAokrw`는 지금 견적의 메뉴 줄 금액(수량 곱),
 * 옵션은 한 번 더해지는 값이다. 지금 카드에 담긴 옵션(`checkedIds`)이 처음 체크된다. 값 글은 `formatWon`만 쓴다 (돈은 bigint).
 * 부제는 메뉴 한 개 값. 연결이 안 주는 값(걸리는 시간 등)은 줄을 만들지 않는다.
 */
export function orderDetail(input: { offer: Offer; baseAokrw: bigint; checkedIds: readonly string[] }): OptionDetail {
  const menu = input.offer.fields["menuName"];
  const title = typeof menu === "object" && menu !== null && "text" in menu && typeof menu.text === "string" && menu.text.trim() !== "" ? menu.text : input.offer.title.text;
  const options = (input.offer.options ?? []).flatMap((o) =>
    o.priceAokrw === undefined
      ? []
      : [{ id: o.id, label: o.label.text, price: "+" + formatWon(o.priceAokrw), amountAokrw: o.priceAokrw.toString(10), checked: input.checkedIds.includes(o.id), available: o.available }],
  );
  return {
    kind: "order",
    title,
    ...(input.offer.priceAokrw === undefined ? {} : { sub: formatWon(input.offer.priceAokrw) }),
    rows: [],
    baseAokrw: input.baseAokrw.toString(10),
    options,
  };
}
