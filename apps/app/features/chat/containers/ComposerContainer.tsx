// design: PhotoAttach.dc.html 2026-12-08c
// design: PhotoAttachKeyboard.dc.html 2026-12-08c
// design: PhotoTray.dc.html 2026-12-08c
// design: PhotoTrayUploading.dc.html 2026-12-08c
// design: ChatWaitStart.dc.html 2026-12-09
// design: DevAnswers1209.dc.html 2026-12-09c
// design: AskSellerQuote.dc.html 2026-12-09f
// design: DevAnswers1209f.dc.html 2026-12-09f
import { CHAT_PHOTO_MAX_PER_MESSAGE } from "@yongi/shared";
import { Composer, PhotoThumb, PhotoTray, color } from "@yongi/ui";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Keyboard, StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { callInterject } from "../../../copy/CallInterject";
import { chatWait } from "../../../copy/Chat";
import { home } from "../../../copy/Home";
import { peerQuote } from "../../../copy/PeerQuote";
import { photos as photosCopy } from "../../../copy/Photos";
import { fill } from "../../../lib/fill";
import { useKeyboardOpen } from "../../../lib/keyboard";
import { useMe } from "../../me/hooks/use-me";
import { useTabPagerZone } from "../../layout/tab-pager/pager-context";
import { useOnline } from "../../net/use-online";
import { useInterjectTarget, useSendInterject } from "../hooks/use-interject";
import { usePhotoUploader } from "../hooks/use-photo-tray";
import { useSendMessage } from "../hooks/use-send-message";
import { DOCK_PAD_BOTTOM, DOCK_PAD_TOP, OPEN_FADE } from "../keyboard-layout";
import { useChatNavStore } from "../store/chat-nav-store";
import { useDraftStore } from "../store/draft-store";
import { usePhotoTrayStore, trayBlocksSend } from "../store/photo-tray-store";
import type { TrayItem, TrayNotice } from "../store/photo-tray-store";
import { useScrollStore } from "../store/scroll-store";
import { useChatState } from "../hooks/use-chat-state";

/** 시안 Home 보드: 입력창은 옆 16, 바닥에서 90 위에 떠 있다 (메뉴바 위). */
const SIDE = 16;
const BOTTOM = 90;
/** ChatBottomFade 보드 (DR-62): 바닥에서 흰 바탕 150(입력창과 메뉴바 자리), 그 위 56 높이로 transparent에서 흰색까지 흐린다. */
const SOLID = 150;
const FADE = 56;
const FADE_HEIGHT = SOLID + FADE;
/** ChatBottomFade 보드 (DR-84): 흐림은 위로 올려 볼 때만 나타난다. 투명도 0에서 1, 150ms (동작 줄이기면 바로, DR-91) */
const FADE_MS = 150;

/**
 * 입력창 (home.md, composer-typing.md). 입력 중 글은 화면 안 상태(zustand). 보내면 내 말풍선을 바로 그리고 입력칸을 비운다.
 * 빈 글, 공백만은 보내지 않는다 (Composer 부품이 막는다). 끊김이면 보내지 않고 글은 입력칸에 남는다 (`submitBlocked`, 쌓아 두었다가 나중에 보내지 않는다).
 */
export function ComposerContainer() {
  const router = useRouter();
  const me = useMe();
  const send = useSendMessage();
  const sendInterject = useSendInterject();
  const callRef = useInterjectTarget();
  const online = useOnline();
  const draft = useDraftStore((store) => store.draft);
  const setDraft = useDraftStore((store) => store.setDraft);
  const replyTo = useDraftStore((store) => store.replyTo);
  const setReplyTo = useDraftStore((store) => store.setReplyTo);
  const keyboardOpen = useKeyboardOpen();
  const items = usePhotoTrayStore((store) => store.items);
  const notice = usePhotoTrayStore((store) => store.notice);
  usePhotoUploader();
  const replying = useChatState()?.reply !== undefined;
  const atBottom = useScrollStore((store) => store.atBottom);
  // 입력창 위에서 시작한 가로 끌기는 탭 밀기가 아니다 (글자 커서, DR-87)
  const zone = useTabPagerZone();
  const reduced = useReducedMotion();
  const fadeOpacity = useSharedValue(atBottom ? 0 : 1);
  useEffect(() => {
    fadeOpacity.value = withTiming(atBottom ? 0 : 1, { duration: reduced ? 0 : FADE_MS });
  }, [atBottom, reduced, fadeOpacity]);
  const fadeStyle = useAnimatedStyle(() => ({ opacity: fadeOpacity.value }));
  // 용이끼리 "꽃용이에게 말하기"의 부탁 (DR-93): 입력칸에 커서와 키보드, 글은 넣지 않는다. 부탁은 한 번 받고 지운다
  const focusRequested = useChatNavStore((store) => store.focusComposer);
  const [focusSignal, setFocusSignal] = useState(0);
  useEffect(() => {
    if (!focusRequested) return;
    useChatNavStore.getState().clearComposerFocus();
    setFocusSignal((n) => n + 1);
  }, [focusRequested]);
  const yongiName = me.data?.user.yongiName;
  if (!yongiName) return null;

  const blocked = trayBlocksSend(items) || (replyTo !== undefined && (items.length > 0 || callRef !== undefined));
  const submit = (): void => {
    const text = draft.trim();
    if (text === "" && items.length === 0) return;
    // 답하는 중 띠가 있는 동안에는 보통 말을 보내지 않는다 (DR-102): 답은 글만, 통화 중 말이나 사진과 섞이지 않는다
    if (replyTo !== undefined && (text === "" || items.length > 0 || callRef !== undefined)) return;
    // 올리는 중이거나 실패한 칸이 있으면 보내지 않는다 (글은 그대로 남는다)
    if (blocked) return;
    setDraft("");
    // 답하는 중 띠가 있을 때 보낸 말만 상대에게 간다 (DR-102): 사진 없이 글만, 보내면 띠를 끈다. 띠 없이 쓴 말은 보통 말이다
    if (replyTo !== undefined) {
      setReplyTo(undefined);
      void send.reply(text, replyTo.questionId);
      return;
    }
    if (items.length > 0) {
      // 사진은 서버에 올라가 있다: 내 말풍선에 기기 안 사본으로 바로 그리고 미리 보기를 비운다 (실패하면 글처럼 되돌린다)
      const ready = items.filter((item): item is TrayItem & { photoId: string; w: number; h: number } => item.photoId !== undefined && item.w !== undefined && item.h !== undefined);
      usePhotoTrayStore.getState().clear();
      void send(text, { ids: ready.map((item) => item.photoId), view: ready.map((item) => ({ id: item.photoId, w: item.w, h: item.h, url: item.file.uri })) });
      return;
    }
    // 사람과 통화 중이면(서버가 끼어들기를 줄 때) 새 심부름이 아니라 통화 중인 용이에게 전한다
    if (callRef !== undefined) void sendInterject(callRef, text);
    else void send(text);
  };

  /** 키보드가 열려 있으면 내리고 PhotoSource 시트 (photo-attach-keyboard.md) */
  const openSource = (): void => {
    Keyboard.dismiss();
    router.push("/chat/photo-source");
  };

  const composer = (
    <Composer
      value={draft}
      onChange={setDraft}
      onSubmit={submit}
      placeholder={fill(callRef !== undefined ? callInterject.placeholderTemplate : home.placeholderTemplate, callRef !== undefined ? { name: yongiName } : { yongiName })}
      micLabel={home.micLabel}
      sendLabel={home.sendLabel}
      submitBlocked={!online}
      // 사진은 새 말로만 보낸다 (통화 중인 용이에게 전하는 말과 상대 물음에 하는 답에는 붙이지 않는다, photos.md)
      attach={{ label: photosCopy.attachLabel, onPress: openSource, disabled: !online || items.length >= CHAT_PHOTO_MAX_PER_MESSAGE || callRef !== undefined || replyTo !== undefined }}
      hasAttachments={items.length > 0}
      sendDisabled={blocked}
      focusSignal={focusSignal}
      {...(replyTo !== undefined ? { replyTo: { label: fill(peerQuote.replyingTemplate, { name: replyTo.peerName }), emphasis: replyTo.peerName, cancelLabel: peerQuote.cancelLabel, onCancel: () => setReplyTo(undefined) } } : {})}
      // 용이가 답을 쓰는 동안 입력이 비어 있으면 마이크 자리가 멈추기 (DR-90). 글을 쓰기 시작하면 보내기 버튼 (부품이 정한다)
      {...(replying ? { stop: { label: chatWait.stopLabel, onPress: () => void send.stop() } } : {})}
      {...(items.length > 0 || notice !== undefined ? { top: <Tray items={items} notice={notice} online={online} /> } : {})}
    />
  );

  // 키보드가 열리면 입력창이 키보드 바로 위에 붙고(메뉴바는 숨는다), 그 위 24만 흰색으로 흐린다 (ChatKeyboard 보드).
  // 트리 모양은 열림과 닫힘이 같아야 한다: 입력칸이 다시 만들어지면 초점을 잃어 키보드가 바로 닫힌다. 스타일만 바꾼다.
  return (
    <>
      {/* 대화를 올려 볼 때 말풍선이 입력창과 메뉴바 밑으로 비쳐 보이지 않게 바닥을 흰색으로 덮는다 (ChatBottomFade 보드, DR-62) */}
      {/* 흰 바탕 150은 늘 있고, 그 위 흐림 56은 맨 아래가 아닐 때만 보인다 */}
      <View pointerEvents="none" style={keyboardOpen ? styles.hidden : styles.fade}>
        {keyboardOpen ? null : (
          <>
            <Animated.View testID="composer-fade" style={[styles.fadeTop, fadeStyle]}>
              <Fade id="composerFade" stop={1} />
            </Animated.View>
            <View style={styles.solid} />
          </>
        )}
      </View>
      <View testID={keyboardOpen ? "composer-dock-open" : "composer-dock"} style={keyboardOpen ? styles.openDock : styles.dock} {...zone}>
        {composer}
        {keyboardOpen ? (
          <Animated.View testID="composer-fade-open" pointerEvents="none" style={[styles.openFade, fadeStyle]}>
            <Fade id="composerFadeOpen" stop={1} />
          </Animated.View>
        ) : null}
      </View>
    </>
  );
}

/** 알림 한 줄은 하나만 (실패 > 크기 > 장수, PhotoStates) */
function noteOf(items: TrayItem[], notice: TrayNotice | undefined): string | undefined {
  const failed = items.filter((item) => item.state === "failed");
  if (failed.length > 0) return failed.some((item) => item.failure === "limit") ? photosCopy.noteLimit : photosCopy.noteFailed;
  if (notice === "tooLarge") return photosCopy.noteTooLarge;
  if (notice === "tooMany") return photosCopy.noteTooMany;
  return undefined;
}

/** 입력창 위 미리 보기 줄 (PhotoTray). 칸마다 올리기 상태, 빼기, 실패한 칸 다시 올리기 */
function Tray({ items, notice, online }: { items: TrayItem[]; notice: TrayNotice | undefined; online: boolean }) {
  const remove = usePhotoTrayStore((store) => store.remove);
  const retry = usePhotoTrayStore((store) => store.retry);
  const note = noteOf(items, notice);
  return (
    <PhotoTray {...(note !== undefined ? { note } : {})}>
      {items.map((item, index) => (
        <PhotoThumb
          key={item.key}
          uri={item.file.uri}
          state={item.state === "done" ? "done" : item.state === "failed" ? "failed" : "uploading"}
          label={fill(photosCopy.thumbLabelTemplate, { n: String(index + 1) })}
          removeLabel={photosCopy.removeLabel}
          retryLabel={photosCopy.retryUploadLabel}
          onRemove={() => remove(item.key)}
          onRetry={() => retry(item.key)}
          disabled={!online}
        />
      ))}
    </PhotoTray>
  );
}

/** 위에서 아래로 transparent에서 흰색까지 (stop 지점부터 아래는 흰색) */
function Fade({ id, stop }: { id: string; stop: number }) {
  return (
    <Svg width="100%" height="100%">
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={color.bg} stopOpacity={0} />
          <Stop offset={String(stop)} stopColor={color.bg} stopOpacity={1} />
          <Stop offset="1" stopColor={color.bg} stopOpacity={1} />
        </LinearGradient>
      </Defs>
      <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${id})`} />
    </Svg>
  );
}

// DR-34: 임시. 화면 틀과 제목, 설명 부품이 packages/ui에 생기면 이 스타일은 없어진다 (시안 보드 값 그대로).
const styles = StyleSheet.create({
  dock: { position: "absolute", left: SIDE, right: SIDE, bottom: BOTTOM },
  openDock: { position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: SIDE, paddingTop: DOCK_PAD_TOP, paddingBottom: DOCK_PAD_BOTTOM, backgroundColor: color.bg },
  openFade: { position: "absolute", left: 0, right: 0, top: -OPEN_FADE, height: OPEN_FADE },
  fade: { position: "absolute", left: 0, right: 0, bottom: 0, height: FADE_HEIGHT },
  fadeTop: { position: "absolute", left: 0, right: 0, top: 0, height: FADE },
  solid: { position: "absolute", left: 0, right: 0, bottom: 0, height: SOLID, backgroundColor: color.bg },
  hidden: { display: "none" },
});
