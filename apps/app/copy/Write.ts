/**
 * 쓰기 확인 카드와 연결 카드의 앱 쪽 글 (WriteConfirm, ConnectCardStates, ConnectPartStates, WriteUnknown 보드와 화면 문서).
 * 카드 머리, 용이 말, 줄, 아래 줄, 실패 글은 서버가 쓴 글 그대로 쓴다. 여기는 앱이 정하는 버튼, 결과 줄 글뿐이다.
 * 보드에 일정 쪽이 없는 글은 메일 보드 글에서 낱말만 바꾼 임시 글이다 (표시 `DR 후보`). 시안이 오면 이 파일만 고친다.
 */
export const write = {
  /** WriteConfirm 보드, 화면 문서: 두 번째 버튼 */
  edit: "고칠래",
  /** 누른 뒤 "만들었어요 · {time}" (ConnectCardStates "쓰기: 보냄"의 일정판, DR 후보). {time} = "오후 5:21" */
  sentTemplate: "만들었어요 · {time}",
  /** 지남 (ConnectPartStates: "일정이면 만들지 않았어요") */
  expiredLabel: "시간이 지나 만들지 않았어요",
  /** 실패 뒤 버튼 (ConnectCardStates "쓰기: 실패"의 일정판, DR 후보). 같은 writeId로만 다시 한다 */
  retry: "다시 만들기",
  /** 실패 뒤 두 번째 버튼 (ConnectCardStates "그만") */
  stop: "그만",
  /** 결과 모름 (WriteUnknown 보드의 일정판, DR 후보). 캘린더는 같은 writeId로 다시 만들 수 있다 */
  unknownLabel: "만들었는지 확인하지 못했어요. 구글 캘린더에서 확인해 주세요.",
  /** 결과 모름: 두 번째 버튼 (WriteUnknown 보드) */
  gotIt: "알겠어",
  /** 연결 카드를 누른 뒤 (ConnectNeeded: 누른 뒤 "연결했어요") */
  connected: "연결했어요",
} as const;
