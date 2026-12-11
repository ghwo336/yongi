import { IntroVideo } from "@yongi/ui";
import type { IntroVideoStatus } from "@yongi/ui";
import { useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useVideoPlayer, VideoView } from "expo-video";
import { useEffect, useState } from "react";
import { StyleSheet } from "react-native";
import { introVideo as copy } from "../../../copy/IntroVideo";
import { announce } from "../../../lib/announce";
import { fill } from "../../../lib/fill";
import { clockText, INTRO_VIDEO_DURATION_SEC } from "../../../lib/intro-video";
import { useServices } from "../../../lib/services";
import { useChatNavStore } from "../../chat/store/chat-nav-store";
import { useMe } from "../hooks/use-me";

/** 재생 위치 글을 고치는 간격 (초) */
const TIME_UPDATE_SEC = 0.25;

/**
 * 용이 소개 영상 (intro-video.md, DR-113): 서버 정적 파일을 expo-video로 받아 재생한다 (앱 번들에 넣지 않는다).
 * 연 순간 처음부터 자동 재생, 소리 켜고 시작. 이어 보기 없음. 주소가 비었거나 재생기가 오류를 내면 실패 모양 ("다시 시도"는 같은 주소로 다시 싣는다).
 * 끝나면 "{이름}에게 시켜 보기"(닫고 대화 탭 입력칸 초점)와 "다시 보기"(처음부터). 닫기, iOS 아래로 쓸기, 안드로이드 뒤로는 닫는다.
 * 열면 화면 읽기에 영상 설명을 한 번 알린다 (영상에 말이 없어서).
 * iOS 무음 스위치: expo-video가 재생 중 오디오 세션을 playback으로 바꿔 무음 스위치를 따르지 않는다 (확인: expo-video 58 AudioSessionPolicy.swift). 확인 필요: 리드.
 */
export function IntroVideoContainer() {
  const router = useRouter();
  const { introVideoUrl } = useServices();
  const me = useMe();
  const player = useVideoPlayer(introVideoUrl === "" ? null : introVideoUrl, (p) => {
    p.loop = false;
    p.muted = false;
    p.timeUpdateEventInterval = TIME_UPDATE_SEC;
    p.play();
  });
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(introVideoUrl === "");
  const [ended, setEnded] = useState(false);
  const [userPaused, setUserPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const [positionSec, setPositionSec] = useState(0);
  const [durationSec, setDurationSec] = useState(INTRO_VIDEO_DURATION_SEC);

  useEffect(() => {
    announce(fill(copy.descriptionTemplate, { sec: String(INTRO_VIDEO_DURATION_SEC) }));
  }, []);

  useEffect(() => {
    const subs = [
      player.addListener("statusChange", ({ status }) => {
        if (status === "error") setFailed(true);
        if (status === "readyToPlay") {
          setFailed(false);
          setReady(true);
        }
        if (status === "loading" || status === "idle") setReady(false);
      }),
      player.addListener("sourceLoad", ({ duration }) => {
        if (duration > 0) setDurationSec(duration);
      }),
      player.addListener("timeUpdate", ({ currentTime }) => setPositionSec(currentTime)),
      player.addListener("playToEnd", () => setEnded(true)),
    ];
    return () => subs.forEach((sub) => sub.remove());
  }, [player]);

  const status: IntroVideoStatus = failed || introVideoUrl === "" ? "failed" : !ready ? "loading" : ended ? "ended" : userPaused ? "paused" : "playing";

  const fromStart = (): void => {
    setEnded(false);
    setUserPaused(false);
    setPositionSec(0);
    player.currentTime = 0;
    player.play();
  };

  const name = me.data?.user.yongiName ?? "";

  return (
    <>
      <StatusBar style="light" />
      <IntroVideo
        status={status}
        video={introVideoUrl === "" ? null : <VideoView testID="intro-video-view" player={player} contentFit="contain" nativeControls={false} allowsPictureInPicture={false} style={StyleSheet.absoluteFill} />}
        positionSec={positionSec}
        durationSec={durationSec}
        timeLabel={(now, total) => fill(copy.timeTemplate, { now: clockText(now), total: clockText(total) })}
        muted={muted}
        labels={{
          close: copy.close,
          mute: copy.mute,
          unmute: copy.unmute,
          play: copy.play,
          pause: copy.pause,
          seek: copy.seek,
          failedTitle: copy.failedTitle,
          failedSub: copy.failedSub,
          retry: copy.retry,
          ask: fill(copy.askTemplate, { name }),
          replay: copy.replay,
        }}
        onClose={() => router.back()}
        onToggleMute={() => {
          player.muted = !muted;
          setMuted(!muted);
        }}
        onPlay={() => {
          setUserPaused(false);
          player.play();
        }}
        onPause={() => {
          setUserPaused(true);
          player.pause();
        }}
        onSeek={(sec) => {
          setPositionSec(sec);
          player.currentTime = sec;
        }}
        onRetry={() => {
          if (introVideoUrl === "") return;
          setFailed(false);
          setReady(false);
          setEnded(false);
          setUserPaused(false);
          player.replace(introVideoUrl);
          player.play();
        }}
        onAsk={() => {
          // 닫고 대화 탭으로, 입력칸에 커서와 키보드 (글은 넣지 않는다, PeerThread "말하기"와 같은 길)
          useChatNavStore.getState().requestComposerFocus();
          router.navigate("/");
        }}
        onReplay={fromStart}
      />
    </>
  );
}
