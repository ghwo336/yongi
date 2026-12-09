import type { ConfirmCard } from "@yongi/shared";
import { common } from "../../../copy/common";
import { market as copy } from "../../../copy/Market";
import { ConfirmCard as ConfirmCardView, Divider, OptionRow, ShareToggle, TrainLeg } from "@yongi/ui";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { Fragment, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useOnline } from "../../net/use-online";
import { useCardAction } from "../hooks/use-card-action";
import { useCardProps } from "../hooks/use-card-props";
import { hasPendingIdempotencyKey } from "../../../lib/idempotency";
import { confirmOperation } from "../../errands/hooks/use-errand-actions";
import { chatKey, useChatDispatch, useChatState } from "../hooks/use-chat-state";
import { cardLife, emptyChatState } from "../store/chat-state";
import { cardBody, cardNote } from "./CardBody";
import { ConditionChips, HoldPart, RatePart, ReceiptButton, usePhotoStrip, verifiedMark } from "./MarketParts";

/**
 * 대화 카드 하나의 그림 (확인 토큰이 있든 없든 같은 모양, 종류를 모른다): 서버 글 그대로의 줄, 말해도 되는 것(ShareToggle),
 * 고르는 줄(OptionRow), 판 밖 메모, 버튼. 토글은 화면 안 상태이고 서버에는 confirm 때만 켠 key 목록으로 간다 (카드가 바뀌면 다시 시작).
 */
export function CardView({ itemKey, card, suggestionId }: { itemKey: string; card: ConfirmCard; suggestionId?: string }) {
  const online = useOnline();
  const state = useChatState() ?? emptyChatState;
  const dispatch = useChatDispatch();
  const life = cardLife(state, itemKey);
  const run = useCardAction(card.errandId);
  const router = useRouter();
  const queryClient = useQueryClient();
  const [on, setOn] = useState<Record<string, boolean>>(() => Object.fromEntries((card.shareable ?? []).map((item) => [item.key, item.on])));
  // 중고 카드 (sell-draft.md ~ deal-done.md): 사진 줄, 남은 날, 조건 알약, 본인 인증 표시, 영수증 링크, 별점 물음. 모두 서버 글과 값 그대로
  const strip = usePhotoStrip(card);
  const props = useCardProps(itemKey, card, {
    ...(strip.present ? { photoIds: strip.uploadedIds } : {}),
    ...(card.shareable !== undefined ? { shared: card.shareable.filter((item) => on[item.key] === true).map((item) => item.key) } : {}),
    ...(suggestionId !== undefined ? { suggestionId } : {}),
  });

  // 진행 중이거나 이미 눌렀거나 지나면 토글은 바꾸지 않는다 (누른 순간을 놓치지 않게 누를 때의 최신 상태로 본다)
  const isLocked = (): boolean => {
    const now = cardLife(queryClient.getQueryData<typeof state>(chatKey) ?? emptyChatState, itemKey);
    // 응답을 못 받아 키가 남아 있으면 다시 누를 때 같은 키로 같은 내용이 가야 하므로 바꾸지 못한다
    const outstanding = card.consentToken !== undefined && hasPendingIdempotencyKey(confirmOperation(card.errandId, card.consentToken));
    return now.life !== "live" || now.busyButton !== undefined || now.otherBusy || outstanding;
  };
  const toggles = card.shareable ? (
    <>
      {card.shareable.map((item) => (
        <ShareToggle key={item.key} label={item.label} value={on[item.key] === true} onChange={(value) => !isLocked() && setOn((before) => ({ ...before, [item.key]: value }))} />
      ))}
    </>
  ) : undefined;

  const options = card.options ? (
    <View style={styles.options}>
      {card.options.map((option, index) => {
        const button = "opt:" + option.id;
        const busy = life.busyButton === button;
        const inactive = life.life !== "live" || !online || life.otherBusy || (life.busyButton !== undefined && !busy);
        return (
          <Fragment key={option.id}>
            {index > 0 ? <Divider /> : null}
            <OptionRow
              {...(option.icon !== undefined ? { icon: option.icon } : {})}
              {...(option.title !== undefined ? { title: option.title } : {})}
              {...(option.sub !== undefined ? { sub: option.sub } : {})}
              {...(option.strong !== undefined ? { strong: option.strong } : {})}
              accessibilityLabel={
                [option.title, option.sub, option.strong].filter(Boolean).join(", ") ||
                (option.train ? `${option.train.dep.station} ${option.train.dep.time} ${common.trainDep}, ${option.train.arr.station} ${option.train.arr.time} ${common.trainArr}, ${option.train.trainType}` : option.button.label)
              }
              busy={busy}
              disabled={inactive}
              onPress={() => {
                // DR-63: 고르는 줄(pick)은 세부 시트를 연다. 고르기는 시트의 버튼이 같은 pick으로 보낸다 (줄 옆 버튼 없음)
                if (option.button.action.do === "pick") router.push({ pathname: "/errands/[id]/option/[optionId]", params: { id: card.errandId, optionId: option.id, cardKey: itemKey, label: option.title ?? option.button.label } });
                else void run(option.button.action, { cardKey: itemKey, button, label: option.title ?? option.button.label, card });
              }}
            >
              {option.train ? <TrainLeg dep={option.train.dep} arr={option.train.arr} trainType={option.train.trainType} depLabel={common.trainDep} arrLabel={common.trainArr} /> : null}
            </OptionRow>
          </Fragment>
        );
      })}
    </View>
  ) : undefined;

  const part = card.market;
  const top = part?.hold !== undefined ? <HoldPart key="m-hold" hold={part.hold} /> : undefined;
  const afterLines =
    part?.peerVerified === true || part?.receiptUrl !== undefined ? (
      <Fragment key="m-after">
        {part.peerVerified === true ? verifiedMark() : null}
        {part.receiptUrl !== undefined ? <ReceiptButton url={part.receiptUrl} /> : null}
      </Fragment>
    ) : undefined;
  const outside = cardNote(card);
  const note =
    outside || part?.rateFor !== undefined ? (
      <>
        {part?.rateFor !== undefined ? <RatePart card={card} question={part.rateFor} onRated={() => dispatch({ type: "pressEnd", key: itemKey, outcome: "used" })} /> : null}
        {outside}
      </>
    ) : undefined;
  // 사진이 1장 이상 올라가기 전에는 "올려 줘"가 꺼지고 이유가 버튼 아래에 (DR-89). 올라간 사진이 있고 다른 사진이 올라가는 중이면 끝날 때까지 busy
  const needsPhoto = strip.present && strip.readyCount === 0 && card.primary?.action.do === "confirm" && props.primary !== undefined;
  const reason = strip.uploading ? copy.uploadWaiting : strip.failed ? copy.uploadFailed : copy.uploadNeedPhoto;
  const view =
    needsPhoto && props.primary
      ? { ...props, primary: { ...props.primary, disabled: true, accessibilityLabel: props.primary.label + ", " + copy.uploadNeedPhoto }, buttonNote: reason }
      : strip.uploading && props.primary
        ? { ...props, primary: { ...props.primary, busy: true } }
        : props;
  return (
    <ConfirmCardView {...view} {...(note ? { note } : {})} {...(strip.node ? { media: strip.node } : {})}>
      {cardBody(card, {
        ...(toggles ? { toggles } : {}),
        ...(options ? { options } : {}),
        ...(top ? { top } : {}),
        ...(part?.conditions !== undefined ? { afterFirst: <ConditionChips key="m-chips" conditions={part.conditions} /> } : {}),
        ...(afterLines ? { afterLines } : {}),
      })}
    </ConfirmCardView>
  );
}

// 시안 ReserveOptions, TrainPick 보드: 고르는 줄과 줄 사이 선까지 사이 6 (다른 줄 묶음은 8)
const styles = StyleSheet.create({ options: { gap: 6 } });
