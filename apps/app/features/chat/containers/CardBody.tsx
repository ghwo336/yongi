import { Divider, FactNote, KvRow, OfferRow, SectionLabel, TrainLeg, color, fontFamily, fontFamilyFor, fontSize } from "@yongi/ui";
import { StyleSheet, Text, View } from "react-native";
import type { ConfirmCard } from "@yongi/shared";
import type { ReactNode } from "react";
import { call } from "../../../copy/Call";
import { common } from "../../../copy/common";

type CardParts = Pick<ConfirmCard, "offer" | "lines" | "notes" | "shareable"> & Partial<Pick<ConfirmCard, "train" | "mockNote" | "market" | "variant">>;

/** 판 밖에 그리는 메모: 환불 전화 확인(말해도 되는 것이 있는 카드)의 방패 아닌 줄은 아이콘 없이, 종 아이콘 줄(RefundDone)은 종과 ink 13 */
const isOutsideNote = (card: CardParts, note: ConfirmCard["notes"][number]): boolean =>
  !note.chain && (card.shareable !== undefined || note.icon === "bell" || (card.market !== undefined && card.market.noteInside !== true && note.icon === "info")); // 중고: info 안내(WantDraft, DealDone)는 판 밖. 내리기 카드(DR-112)는 판 안

/**
 * 확인 카드와 막힘 카드의 흰 판 안 (confirm.md, over-limit.md, blocked.md, refund-confirm.md, reserve-options.md):
 * 상품(offer)과 줄 사이 Divider, `divider`인 줄 앞 Divider, 줄(`tone` 그대로), 말해도 되는 것(`toggles`, 위에 Divider와 제목),
 * 고르는 줄(`options`), 판 끝 메모 (`chain: true`만 방패, 나머지는 방패 없이). 판 밖 메모는 `cardNote`.
 * 문장, 금액은 서버가 쓴 그대로다. 줄도 메모도 없으면 판을 그리지 않는다 (null).
 */
export function cardBody(
  card: CardParts,
  extras: {
    toggles?: ReactNode;
    options?: ReactNode;
    /** 판 맨 위 (남은 날 칸, 사진 줄) */
    top?: ReactNode;
    /** 첫 줄 바로 뒤 (구하기 조건 알약) */
    afterFirst?: ReactNode;
    /** 줄 뒤 (본인 인증 표시, 영수증 링크) */
    afterLines?: ReactNode;
  } = {},
): ReactNode {
  const parts: ReactNode[] = [];
  // 연습 예매 표시: 흰 판 맨 위 회색 한 줄 (서버 mockNote가 있을 때만, train.md, train-pick.md)
  // 고르는 줄과 같이 있으면 둘 사이도 6 (TrainPick 보드)
  const mock = card.mockNote !== undefined ? <FactNote key="mock" icon="info" tone="muted" size={12} text={card.mockNote} /> : null;
  const mockWithOptions = mock !== null && extras.options !== undefined && card.train === undefined && extras.top === undefined && card.market?.title === undefined && card.offer === undefined && card.lines.length === 0;
  if (mock !== null && !mockWithOptions) parts.push(mock);
  if (card.train) {
    parts.push(<TrainLeg key="train" size="lg" dep={card.train.dep} arr={card.train.arr} trainType={card.train.trainType} depLabel={common.trainDep} arrLabel={common.trainArr} />);
    if (card.lines.length > 0 && card.lines[0]?.divider !== true) parts.push(<Divider key="train-divider" />);
  }
  if (extras.top) parts.push(extras.top);
  // 중고 매물 초안: 제목과 설명이 판 첫 두 줄 (서버 글)
  if (card.market?.title !== undefined) {
    parts.push(
      <Text key="m-title" style={styles.title}>
        {card.market.title}
      </Text>,
    );
    if (card.market.body !== undefined)
      parts.push(
        <Text key="m-body" style={styles.body}>
          {card.market.body}
        </Text>,
      );
    if (card.lines.length > 0 && card.lines[0]?.divider !== true) parts.push(<Divider key="m-divider" />);
  }
  if (card.offer) {
    const { icon, title, sub, price, note } = card.offer;
    parts.push(<OfferRow key="offer" icon={icon} iconSize={note !== undefined ? 40 : 44} title={title} {...(sub !== undefined ? { sub } : {})} {...(price !== undefined ? { price } : {})} {...(note !== undefined ? { note } : {})} {...(card.market?.thumb !== undefined ? { photo: { url: card.market.thumb.url } } : {})} />);
    if (card.lines.length > 0 && card.lines[0]?.divider !== true) parts.push(<Divider key="offer-divider" />);
  }
  card.lines.forEach((line, index) => {
    if (line.divider === true) parts.push(<Divider key={"d" + String(index)} />);
    parts.push(<KvRow key={"l" + String(index)} label={line.label} value={line.value} {...(line.tone !== undefined ? { tone: line.tone } : {})} />);
    if (index === 0 && extras.afterFirst) parts.push(extras.afterFirst);
  });
  if (extras.afterLines) parts.push(extras.afterLines);
  if (extras.toggles) {
    if (parts.length > 0) parts.push(<Divider key="share-divider" />);
    parts.push(<SectionLabel key="share-header" tone="ink" text={call.shareHeader} />);
    parts.push(extras.toggles);
  }
  if (extras.options) {
    if (mockWithOptions) {
      parts.push(
        <View key="mock-options" style={styles.mockOptions}>
          {mock}
          {extras.options}
        </View>,
      );
    } else parts.push(extras.options);
  }
  // 막힘 카드 (Blocked, BlockedMore, BlockedMore2 보드): 줄과 방패 메모 사이에 선 하나
  const firstInside = card.notes.find((note) => !isOutsideNote(card, note));
  if (card.variant === "blocked" && firstInside?.chain === true && card.lines.length > 0) parts.push(<Divider key="blocked-divider" />);
  card.notes.forEach((note, index) => {
    if (isOutsideNote(card, note)) return;
    // 방패는 체인이 실제로 막는 것에만 (CLAUDE.md 11): chain이 거짓이면 방패 대신 서버가 정한 다른 아이콘
    const icon = note.chain ? "shield" : note.icon === "shield" ? undefined : note.icon;
    // 내리기 카드의 흥정 중 줄 (MarketWithdrawStates 3번 타일): 12/17, 두 줄로 넘어갈 수 있다
    parts.push(<FactNote key={"n" + String(index)} text={note.text} tone="muted" size={12} {...(icon !== undefined ? { icon } : {})} {...(card.market?.noteInside === true ? { wrap: true } : {})} />);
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

// DR-34: 임시. 화면 틀과 제목, 설명 부품이 packages/ui에 생기면 이 스타일은 없어진다 (시안 보드 SellDraft, DealBuyer 값 그대로: 제목 15/600, 설명 13).
const styles = StyleSheet.create({
  mockOptions: { gap: 6 },
  title: { fontFamily: fontFamilyFor("600"), fontSize: fontSize.body, color: color.ink },
  body: { fontFamily, fontSize: fontSize.sub2, lineHeight: 19, color: color.muted },
});
