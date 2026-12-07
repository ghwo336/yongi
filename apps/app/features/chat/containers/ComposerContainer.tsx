import { Composer, color } from "@yongi/ui";
import { StyleSheet, View } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { callInterject } from "../../../copy/CallInterject";
import { home } from "../../../copy/Home";
import { fill } from "../../../lib/fill";
import { useMe } from "../../me/hooks/use-me";
import { useOnline } from "../../net/use-online";
import { useInterjectTarget, useSendInterject } from "../hooks/use-interject";
import { useSendMessage } from "../hooks/use-send-message";
import { useDraftStore } from "../store/draft-store";

/** 시안 Home 보드: 입력창은 옆 16, 바닥에서 90 위에 떠 있다 (메뉴바 위). */
const SIDE = 16;
const BOTTOM = 90;
/** ChatBottomFade 보드 (DR-62): 바닥에서 흰 바탕 150(입력창과 메뉴바 자리), 그 위 56 높이로 transparent에서 흰색까지 흐린다. */
const SOLID = 150;
const FADE = 56;
const FADE_HEIGHT = SOLID + FADE;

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

  return (
    <>
      {/* 대화를 올려 볼 때 말풍선이 입력창과 메뉴바 밑으로 비쳐 보이지 않게 바닥을 흰색으로 덮는다 (ChatBottomFade 보드, DR-62) */}
      <View pointerEvents="none" style={styles.fade}>
        <Svg width="100%" height="100%">
          <Defs>
            <LinearGradient id="composerFade" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={color.bg} stopOpacity={0} />
              <Stop offset={String(FADE / FADE_HEIGHT)} stopColor={color.bg} stopOpacity={1} />
              <Stop offset="1" stopColor={color.bg} stopOpacity={1} />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" fill="url(#composerFade)" />
        </Svg>
      </View>
      <View style={styles.dock}>
      <Composer
        value={draft}
        onChange={setDraft}
        onSubmit={submit}
        placeholder={fill(callRef !== undefined ? callInterject.placeholderTemplate : home.placeholderTemplate, callRef !== undefined ? { name: yongiName } : { yongiName })}
        micLabel={home.micLabel}
        sendLabel={home.sendLabel}
        submitBlocked={!online}
      />
      </View>
    </>
  );
}

// DR-34: 임시. 화면 틀과 제목, 설명 부품이 packages/ui에 생기면 이 스타일은 없어진다 (시안 보드 값 그대로).
const styles = StyleSheet.create({
  dock: { position: "absolute", left: SIDE, right: SIDE, bottom: BOTTOM },
  fade: { position: "absolute", left: 0, right: 0, bottom: 0, height: FADE_HEIGHT },
});
