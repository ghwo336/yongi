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

/** 식당 세부. `pickText`는 후보 줄이 보내는 글(말풍선)과 같다. 후보 카드가 보증금 0원을 빼므로 보증금은 늘 있다. */
export function reserveDetail(input: { title: string; offer: Offer; optionId: string; pickText: string }): OptionDetail {
  const { offer } = input;
  const open = (offer.options ?? []).filter((o) => o.available);
  const dated = open.filter((o) => o.startAtMs !== undefined);
  const first = dated[0]?.startAtMs;
  const times = (dated.length > 0 ? dated.map((o) => slotClock(o.startAtMs ?? 0)) : open.map((o) => o.label.text)).join(" · ");
  const area = offer.fields["area"];
  const cancel = offer.fields["cancelPolicy"];
  const rows = [
    { label: "빈 시간", value: open.length === 0 ? "없음" : (first === undefined ? "" : kstWeekdayName(first) + " ") + times, tone: "strong" as const },
    ...(offer.priceAokrw === undefined ? [] : [{ label: "보증금", value: formatWon(offer.priceAokrw), tone: "strong" as const }]),
    ...(typeof cancel === "object" ? [{ label: "취소", value: cancel.text, tone: "strong" as const }] : []),
  ];
  return {
    kind: "reserve",
    title: input.title,
    ...(typeof area === "object" ? { sub: area.text + " 근처" } : {}),
    rows,
    button: { label: "이 가게로 정하기", action: { do: "pick", optionId: input.optionId, text: input.pickText } },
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
 * 연결은 남은 자리 수를 모르므로 안 팔면 "매진"만 쓴다.
 */
export function trainDetail(input: { offer: Offer; optionId: string }): OptionDetail | undefined {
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
          label: withParticle(label, "으로/로") + " 정하기",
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
