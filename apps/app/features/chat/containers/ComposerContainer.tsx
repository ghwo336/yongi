import { Composer, color } from "@yongi/ui";
import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { callInterject } from "../../../copy/CallInterject";
import { home } from "../../../copy/Home";
import { fill } from "../../../lib/fill";
import { useKeyboardOpen } from "../../../lib/keyboard";
import { useMe } from "../../me/hooks/use-me";
import { useTabPagerZone } from "../../layout/tab-pager/pager-context";
import { useOnline } from "../../net/use-online";
import { useInterjectTarget, useSendInterject } from "../hooks/use-interject";
import { useSendMessage } from "../hooks/use-send-message";
import { DOCK_PAD_BOTTOM, DOCK_PAD_TOP, OPEN_FADE } from "../keyboard-layout";
import { useDraftStore } from "../store/draft-store";
import { useScrollStore } from "../store/scroll-store";

/** 시안 Home 보드: 입력창은 옆 16, 바닥에서 90 위에 떠 있다 (메뉴바 위). */
const SIDE = 16;
const BOTTOM = 90;
/** ChatBottomFade 보드 (DR-62): 바닥에서 흰 바탕 150(입력창과 메뉴바 자리), 그 위 56 높이로 transparent에서 흰색까지 흐린다. */
const SOLID = 150;
const FADE = 56;
const FADE_HEIGHT = SOLID + FADE;
/** ChatBottomFade 보드 (DR-84): 흐림은 위로 올려 볼 때만 나타난다. 투명도 0에서 1, 120ms (동작 줄이기면 바로) */
const FADE_MS = 120;

/**
 * 입력창 (home.md, composer-typing.md). 입력 중 글은 화면 안 상태(zustand). 보내면 내 말풍선을 바로 그리고 입력칸을 비운다.
 * 빈 글, 공백만은 보내지 않는다 (Composer 부품이 막는다). 끊김이면 보내지 않고 글은 입력칸에 남는다 (`submitBlocked`, 쌓아 두었다가 나중에 보내지 않는다).
 */
export function ComposerContainer() {
  const me = useMe();
  const send = useSendMessage();
  const sendInterject = useSendInterject();
  const callRef = useInterjectTarget();
  const online = useOnline();
  const draft = useDraftStore((store) => store.draft);
  const setDraft = useDraftStore((store) => store.setDraft);
  const keyboardOpen = useKeyboardOpen();
  const atBottom = useScrollStore((store) => store.atBottom);
  // 입력창 위에서 시작한 가로 끌기는 탭 밀기가 아니다 (글자 커서, DR-87)
  const zone = useTabPagerZone();
  const reduced = useReducedMotion();
  const fadeOpacity = useSharedValue(atBottom ? 0 : 1);
  useEffect(() => {
    fadeOpacity.value = withTiming(atBottom ? 0 : 1, { duration: reduced ? 0 : FADE_MS });
  }, [atBottom, reduced, fadeOpacity]);
  const fadeStyle = useAnimatedStyle(() => ({ opacity: fadeOpacity.value }));
  const yongiName = me.data?.user.yongiName;
  if (!yongiName) return null;

  const submit = (): void => {
    const text = draft.trim();
    if (text === "") return;
    setDraft("");
    // 사람과 통화 중이면(서버가 끼어들기를 줄 때) 새 심부름이 아니라 통화 중인 용이에게 전한다
    if (callRef !== undefined) void sendInterject(callRef, text);
    else void send(text);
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
