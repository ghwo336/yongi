import { Bubble, FaceRating, TextButton } from "@yongi/ui";
import type { StoredChatEvent } from "@yongi/shared";
import { useRouter } from "expo-router";
import { common } from "../../../copy/common";
import { useMe } from "../../me/hooks/use-me";
import { useOnline } from "../../net/use-online";
import { useCardAction } from "../hooks/use-card-action";
import { useChatState } from "../hooks/use-chat-state";
import { cardLife, emptyChatState } from "../store/chat-state";

type ResultEvent = Extract<StoredChatEvent, { type: "result" }>;
type RatingEvent = Extract<StoredChatEvent, { type: "rating" }>;

/**
 * 다녀옴 말풍선 (SSE `result`): 서버가 판정한 뒤에만 온다. 글은 서버 것 그대로, `receipt`가 참이면 말풍선 안에 영수증 링크
 * (누르면 `errands/[id]/receipt`). 앱이 성공을 먼저 그리지 않는다 (money-moments.md). 진동은 `useResultHaptics` 한 곳.
 */
export function ResultBubbleContainer({ result }: { result: ResultEvent }) {
  const router = useRouter();
  const me = useMe();
  const speaker = me.data?.user.yongiName;
  if (!speaker) return null;
  return (
    <Bubble from="yongi" text={result.text} speakerLabel={speaker}>
      {result.receipt ? (
        <TextButton
          icon="shield"
          tone="muted"
          label={common.receiptLink}
          onPress={() => router.push({ pathname: "/errands/[id]/receipt", params: { id: result.errandId } })}
        />
      ) : null}
    </Bubble>
  );
}

/**
 * 평가 말풍선 (SSE `rating`, order-done.md): "어땠어용?" 아래 얼굴 칸 셋. 누르면 그 칸의 `CardAction`(`rate`)을 `useCardAction`이 실행하고
 * 그 칸만 busy, 다른 칸은 비활성. 평가는 말 버튼이라 진동이 없다. 누른 뒤(씀)의 줄 모양은 FaceRating에 prop이 없어 칸을 그리지 않는다 (보고).
 */
export function RatingContainer({ itemKey, rating }: { itemKey: string; rating: RatingEvent }) {
  const me = useMe();
  const online = useOnline();
  const state = useChatState() ?? emptyChatState;
  const run = useCardAction(rating.errandId);
  const life = cardLife(state, itemKey);
  const user = me.data?.user;
  if (!user?.yongiName || !user.species) return null;

  const faces = rating.options.flatMap((option) => (option.action.do === "rate" ? [{ face: option.action.face, label: option.label }] : []));
  const busyFace = life.busyButton?.startsWith("face:") ? (Number(life.busyButton.slice(5)) as 1 | 2 | 3) : undefined;
  return (
    <Bubble from="yongi" text={rating.say} speakerLabel={user.yongiName}>
      {life.life === "used" ? null : (
        <FaceRating
          species={user.species}
          items={faces}
          {...(busyFace !== undefined ? { busyFace } : {})}
          disabled={!online || life.otherBusy || life.busyButton !== undefined}
          onPick={(face) => {
            const option = rating.options.find((candidate) => candidate.action.do === "rate" && candidate.action.face === face);
            if (option) void run(option.action, { cardKey: itemKey, button: "face:" + String(face), label: option.label });
          }}
        />
      )}
    </Bubble>
  );
}
