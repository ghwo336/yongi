import type { LiveCardView } from "@yongi/shared";
import { CheckRow, LiveCard, Panel } from "@yongi/ui";
import { useRouter } from "expo-router";
import { common } from "../../../copy/common";

/**
 * 진행 카드 (main.md, order-live.md, order-done.md의 LiveCard): 같은 심부름이면 그 자리에서 바뀐다 (대화 상태가 정한다).
 * 서버 글을 그대로 넘긴다 (`state`, `icon`, `title`, `sub`, `startedAtMs`, 끝난 카드의 `doneText`). 확인 줄은 흰 판 안 CheckRow.
 * 누르면 심부름 상세. 통화 자막, 넘기기, 끝난 통화 요약은 전화 단계(3)의 화면과 함께 만든다.
 */
export function LiveCardContainer({ live }: { live: LiveCardView }) {
  const router = useRouter();
  const checks = live.checks ?? [];
  return (
    <LiveCard
      state={live.state}
      icon={live.icon}
      title={live.title}
      {...(live.sub !== undefined ? { sub: live.sub } : {})}
      {...(live.startedAtMs !== undefined ? { startedAtMs: live.startedAtMs } : {})}
      {...(live.doneText !== undefined ? { doneLabel: live.doneText } : {})}
      onPress={() => router.push({ pathname: "/errands/[id]", params: { id: live.errandId } })}
    >
      {checks.length > 0 ? (
        <Panel tone="white">
          {checks.map((check, index) => (
            <CheckRow key={String(index)} state={check.state} text={check.text} a11yPrefix={common.checkA11y[check.state]} />
          ))}
        </Panel>
      ) : null}
    </LiveCard>
  );
}
