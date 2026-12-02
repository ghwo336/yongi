import { Divider, FactNote, KvRow, OfferRow, SectionLabel, TrainLeg } from "@yongi/ui";
import type { ConfirmCard } from "@yongi/shared";
import type { ReactNode } from "react";
import { call } from "../../../copy/Call";
import { common } from "../../../copy/common";

type CardParts = Pick<ConfirmCard, "offer" | "lines" | "notes" | "shareable"> & Partial<Pick<ConfirmCard, "train" | "mockNote">>;

/** 판 밖에 그리는 메모: 환불 전화 확인(말해도 되는 것이 있는 카드)의 방패 아닌 줄은 아이콘 없이, 종 아이콘 줄(RefundDone)은 종과 ink 13 */
const isOutsideNote = (card: CardParts, note: ConfirmCard["notes"][number]): boolean =>
  !note.chain && (card.shareable !== undefined || note.icon === "bell");

/**
 * 확인 카드와 막힘 카드의 흰 판 안 (confirm.md, over-limit.md, blocked.md, refund-confirm.md, reserve-options.md):
 * 상품(offer)과 줄 사이 Divider, `divider`인 줄 앞 Divider, 줄(`tone` 그대로), 말해도 되는 것(`toggles`, 위에 Divider와 제목),
 * 고르는 줄(`options`), 판 끝 메모 (`chain: true`만 방패, 나머지는 방패 없이). 판 밖 메모는 `cardNote`.
 * 문장, 금액은 서버가 쓴 그대로다. 줄도 메모도 없으면 판을 그리지 않는다 (null).
 */
export function cardBody(card: CardParts, extras: { toggles?: ReactNode; options?: ReactNode } = {}): ReactNode {
  const parts: ReactNode[] = [];
  // 연습 예매 표시: 흰 판 맨 위 회색 한 줄 (서버 mockNote가 있을 때만, train.md, train-pick.md)
  if (card.mockNote !== undefined) parts.push(<FactNote key="mock" icon="info" tone="muted" size={12} text={card.mockNote} />);
  if (card.train) {
    parts.push(<TrainLeg key="train" size="lg" dep={card.train.dep} arr={card.train.arr} trainType={card.train.trainType} depLabel={common.trainDep} arrLabel={common.trainArr} />);
    if (card.lines.length > 0 && card.lines[0]?.divider !== true) parts.push(<Divider key="train-divider" />);
  }
  if (card.offer) {
    const { icon, title, sub, price, note } = card.offer;
    parts.push(<OfferRow key="offer" icon={icon} title={title} {...(sub !== undefined ? { sub } : {})} {...(price !== undefined ? { price } : {})} {...(note !== undefined ? { note } : {})} />);
    if (card.lines.length > 0 && card.lines[0]?.divider !== true) parts.push(<Divider key="offer-divider" />);
  }
  card.lines.forEach((line, index) => {
    if (line.divider === true) parts.push(<Divider key={"d" + String(index)} />);
    parts.push(<KvRow key={"l" + String(index)} label={line.label} value={line.value} {...(line.tone !== undefined ? { tone: line.tone } : {})} />);
  });
  if (extras.toggles) {
    if (parts.length > 0) parts.push(<Divider key="share-divider" />);
    parts.push(<SectionLabel key="share-header" tone="ink" text={call.shareHeader} />);
    parts.push(extras.toggles);
  }
  if (extras.options) parts.push(extras.options);
  card.notes.forEach((note, index) => {
    if (isOutsideNote(card, note)) return;
    // 방패는 체인이 실제로 막는 것에만 (CLAUDE.md 11): chain이 거짓이면 방패 대신 서버가 정한 다른 아이콘
    const icon = note.chain ? "shield" : note.icon === "shield" ? undefined : note.icon;
    parts.push(<FactNote key={"n" + String(index)} text={note.text} tone="muted" size={12} {...(icon !== undefined ? { icon } : {})} />);
  });
  return parts.length > 0 ? <>{parts}</> : null;
}

/** 판 밖 메모 (ConfirmCard `note`). 없으면 null. */
export function cardNote(card: CardParts): ReactNode {
  const out = card.notes.filter((note) => isOutsideNote(card, note));
  if (out.length === 0) return null;
  return (
    <>
      {out.map((note, index) =>
        note.icon === "bell" ? (
          <FactNote key={String(index)} text={note.text} icon="bell" tone="ink" size={13} />
        ) : (
          <FactNote key={String(index)} text={note.text} tone="muted" size={12} />
        ),
      )}
    </>
  );
}
