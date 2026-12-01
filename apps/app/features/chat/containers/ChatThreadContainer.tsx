import { Bubble, MessageList, PromptChip, SectionLabel } from "@yongi/ui";
import type { ReactNode } from "react";
import { home } from "../../../copy/Home";
import { fill } from "../../../lib/fill";
import { useMe } from "../../me/hooks/use-me";
import { useChatItems } from "../hooks/use-chat-state";
import { useSendMessage } from "../hooks/use-send-message";
import type { ChatState } from "../store/chat-state";

type Row = { key: string; node: ReactNode };

/**
 * 대화 목록 (home.md). 기록과 스트림을 합친 항목을 아래가 가장 새로 그린다. 항목이 비었으면 인사와 예시 세 줄 (Home 보드).
 * 1a는 내 말풍선, 용이 말(say), 오는 중인 용이 말만 그린다. 카드 항목(확인, 진행, 막힘 등)은 카드 컨테이너가 생기는 1b에서 그린다.
 * 기록을 불러오는 중, 불러오기 실패는 해당 보드(StateLoading, StateFail)가 이 단계에 없어 아무것도 그리지 않는다.
 */
export function ChatThreadContainer() {
  const me = useMe();
  const chat = useChatItems();
  const send = useSendMessage();
  const user = me.data?.user;
  const state = chat.state;
  if (!user?.yongiName || !state) return null;

  const yongiName = user.yongiName;
  const rows = isEmpty(state)
    ? emptyRows(fill(home.greetingTemplate, { name: user.displayName }), yongiName, (text) => void send(text))
    : threadRows(state, yongiName);

  return <MessageList items={rows} keyOf={(row) => row.key} renderItem={(row) => row.node} />;
}

function isEmpty(state: ChatState): boolean {
  return state.items.length === 0 && state.draft === "";
}

/** 시안 순서 위에서 아래: 인사, 안내 글, 예시 셋. MessageList는 아래가 첫째라 거꾸로 만든다. */
function emptyRows(greeting: string, yongiName: string, onPrompt: (text: string) => void): Row[] {
  const rows: Row[] = [
    { key: "greeting", node: <Bubble from="yongi" text={greeting} speakerLabel={yongiName} /> },
    { key: "prompts-label", node: <SectionLabel tone="muted" text={home.promptsLabel} /> },
    ...home.prompts.map((prompt) => ({ key: "prompt:" + prompt.text, node: <PromptChip icon={prompt.icon} text={prompt.text} onPress={() => onPrompt(prompt.text)} /> })),
  ];
  return rows.reverse();
}

function threadRows(state: ChatState, yongiName: string): Row[] {
  const rows: Row[] = [];
  for (const item of state.items) {
    if (item.kind === "user") rows.push({ key: item.key, node: <Bubble from="me" text={item.text} speakerLabel={home.speakerMe} /> });
    else if (item.event.type === "say") rows.push({ key: item.key, node: <Bubble from="yongi" text={item.event.text} speakerLabel={yongiName} /> });
  }
  if (state.draft !== "") rows.push({ key: "draft", node: <Bubble from="yongi" text={state.draft} speakerLabel={yongiName} /> });
  return rows.reverse();
}
