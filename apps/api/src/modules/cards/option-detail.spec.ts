import { describe, expect, it } from "vitest";
import type { Offer } from "@yongi/connectors";
import { durationText, reserveDetail, trainDetail } from "./option-detail";

describe("durationText (TrainDetail 소요)", () => {
  it("시간과 분", () => {
    expect(durationText(0, (2 * 60 + 40) * 60_000)).toBe("2시간 40분");
    expect(durationText(0, 60 * 60_000)).toBe("1시간");
    expect(durationText(0, 40 * 60_000)).toBe("40분");
    expect(durationText(5 * 60_000, 0)).toBe("0분");
  });
});

describe("reserveDetail 시간대 (ReserveDetail 보드)", () => {
  const ext = (text: string) => ({ text, source: "reservation-mock" }) as never;
  const at = (h: number, m: number) => Date.UTC(2026, 11, 11, h - 9, m); // 12/11 금요일 KST
  const offer = (options: Offer["options"]): Offer => ({ offerRef: "r", title: ext("강남 화로"), available: true, priceAokrw: 20_000n * 10n ** 18n, fields: { cancelPolicy: ext("하루 전까지") }, ...(options === undefined ? {} : { options }) }) as never;
  const input = { title: "강남 화로", optionId: "o1", pickText: "강남 화로로 해 줘" };

  it("빈 시간대만 알약으로, 처음은 후보가 가진 시각, 버튼은 {시각}로 예약하기와 slot", () => {
    const d = reserveDetail({
      ...input,
      candidateStartAtMs: at(19, 30),
      offer: offer([
        { id: "19:00", label: ext("19:00"), available: true, startAtMs: at(19, 0) },
        { id: "19:30", label: ext("19:30"), available: true, startAtMs: at(19, 30) },
        { id: "20:00", label: ext("20:00"), available: false, startAtMs: at(20, 0) },
      ]),
    });
    if (d.kind !== "reserve") throw new Error("식당이 아니다");
    expect(d.slotsLabel).toBe("금요일 빈 시간");
    expect(d.chosen).toBe("19:30");
    expect(d.slots?.map((s) => [s.id, s.label, s.button.label])).toEqual([["19:00", "7:00", "7:00로 예약하기"], ["19:30", "7:30", "7:30로 예약하기"]]);
    expect(d.slots?.[1]?.button.action).toEqual({ do: "pick", optionId: "o1", text: "강남 화로 7:30로 해 줘", slot: "19:30" });
    expect(d.rows.map((r) => r.label)).toEqual(["보증금", "취소"]);
  });

  it("후보가 가진 시각이 이미 없으면 첫 시간대. 시각을 아는 빈 시간이 없으면 시간대 없이 연결 글 줄과 버튼 하나 (없는 값을 지어내지 않는다)", () => {
    const d = reserveDetail({ ...input, candidateStartAtMs: at(21, 0), offer: offer([{ id: "19:00", label: ext("19:00"), available: true, startAtMs: at(19, 0) }]) });
    if (d.kind !== "reserve") throw new Error("식당이 아니다");
    expect(d.chosen).toBe("19:00");
    const none = reserveDetail({ ...input, offer: offer([{ id: "저녁", label: ext("저녁"), available: true }]) });
    if (none.kind !== "reserve") throw new Error("식당이 아니다");
    expect(none.slots).toBeUndefined();
    expect(none.rows[0]).toMatchObject({ label: "빈 시간", value: "저녁" });
    expect(none.button.action).toEqual({ do: "pick", optionId: "o1", text: "강남 화로로 해 줘" });
    const gone = reserveDetail({ ...input, offer: offer([{ id: "19:00", label: ext("19:00"), available: false, startAtMs: at(19, 0) }]) });
    if (gone.kind !== "reserve") throw new Error("식당이 아니다");
    expect(gone.rows[0]).toMatchObject({ label: "빈 시간", value: "없음" });
  });
});

describe("trainDetail 버튼 값 (확인 카드와 같은 합계)", () => {
  const ext = (text: string) => ({ text, source: "transport-mock" }) as never;
  const offer = { offerRef: "t", title: ext("KTX"), available: true, fields: {}, train: { depAtMs: Date.UTC(2026, 11, 8, 0, 0), arrAtMs: Date.UTC(2026, 11, 8, 2, 40), trainType: "KTX", depStation: "서울", arrStation: "부산" }, options: [{ id: "특실", label: ext("특실"), priceAokrw: 70_000n * 10n ** 18n, available: true }] } as never as Offer;
  it("장수를 곱한 합계, 장수를 모르면 값 없이", () => {
    const two = trainDetail({ offer, optionId: "o", seatCount: 2 });
    const none = trainDetail({ offer, optionId: "o" });
    if (two?.kind !== "train" || none?.kind !== "train") throw new Error("열차가 아니다");
    expect(two.choices[0]?.price).toBe("70,000원");
    expect(two.choices[0]?.button.label).toBe("특실로 정하기 · 140,000원");
    expect(none.choices[0]?.button.label).toBe("특실로 정하기");
  });
});
