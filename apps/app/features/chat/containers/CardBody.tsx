import { Divider, FactNote, KvRow, OfferRow } from "@yongi/ui";
import type { ConfirmCard } from "@yongi/shared";
import type { ReactNode } from "react";

/**
 * 확인 카드와 막힘 카드의 흰 판 안 (confirm.md, over-limit.md, blocked.md): 상품(offer)과 줄 사이 Divider,
 * `divider`인 줄 앞 Divider, 줄(`tone` 그대로), 판 끝 메모 (`chain: true`만 방패, 나머지는 방패 없이).
 * 문장, 금액은 서버가 쓴 그대로다. 줄도 메모도 없으면 판을 그리지 않는다 (null).
 */
export function cardBody(card: Pick<ConfirmCard, "offer" | "lines" | "notes">): ReactNode {
  const parts: ReactNode[] = [];
  if (card.offer) {
    const { icon, title, sub, price, note } = card.offer;
    parts.push(<OfferRow key="offer" icon={icon} title={title} {...(sub !== undefined ? { sub } : {})} {...(price !== undefined ? { price } : {})} {...(note !== undefined ? { note } : {})} />);
    if (card.lines.length > 0 && card.lines[0]?.divider !== true) parts.push(<Divider key="offer-divider" />);
  }
  card.lines.forEach((line, index) => {
    if (line.divider === true) parts.push(<Divider key={"d" + String(index)} />);
    parts.push(<KvRow key={"l" + String(index)} label={line.label} value={line.value} {...(line.tone !== undefined ? { tone: line.tone } : {})} />);
  });
  card.notes.forEach((note, index) => {
    // 방패는 체인이 실제로 막는 것에만 (CLAUDE.md 11): chain이 거짓이면 방패 대신 서버가 정한 다른 아이콘
    const icon = note.chain ? "shield" : note.icon === "shield" ? undefined : note.icon;
    parts.push(<FactNote key={"n" + String(index)} text={note.text} tone="muted" size={12} {...(icon !== undefined ? { icon } : {})} />);
  });
  return parts.length > 0 ? <>{parts}</> : null;
}
