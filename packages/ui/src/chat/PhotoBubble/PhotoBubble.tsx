import { useState } from "react";
import { Image, Pressable, View } from "react-native";
import type { ViewStyle } from "react-native";
import { Text } from "../../Text";
import { Icon } from "../../base/Icon";
import {
  CELL,
  PLACEHOLDER_ICON,
  SINGLE_MAX_LONG_EDGE,
  SINGLE_MAX_WIDTH,
  TALL_HEIGHT,
  TWO_HEIGHT,
  styles,
} from "./PhotoBubble.styles";

export type PhotoBubblePhoto = { id: string; uri: string | null; w: number; h: number };

export type PhotoBubbleProps = {
  /** 1~4장. uri가 null이면 보관 기간이 지난 사진 */
  photos: PhotoBubblePhoto[];
  /** "사진 3장, 크게 보기" */
  label: string;
  /** "보관 기간이 지난 사진이에요" */
  expiredLabel: string;
  /** "못 불러왔어요" */
  failLabel: string;
  /** "다시 불러오기" */
  retryLabel: string;
  onOpen: (index: number) => void;
  /** 주소 다시 받기 (사람이 누를 때만, 자동으로 다시 하지 않는다) */
  onRetry: () => void;
};

/** 한 장의 크기: 비율 그대로, 폭 210까지, 긴 변 280까지 (키우지 않는 보장은 없다: 서버 사본은 긴 변 1600) */
export function singlePhotoSize(w: number, h: number): { width: number; height: number } {
  if (w <= 0 || h <= 0) return { width: SINGLE_MAX_WIDTH, height: SINGLE_MAX_WIDTH };
  const scale = Math.min(SINGLE_MAX_WIDTH / w, SINGLE_MAX_LONG_EDGE / h);
  return { width: Math.round(w * scale), height: Math.round(h * scale) };
}

/**
 * 대화 안 내 사진 말풍선 (오른쪽 붙임). 한 장은 비율대로, 2~4장은 격자. 말풍선 하나가 버튼 하나로 읽히고,
 * 누른 칸의 순서로 크게 보기를 연다. 이미지를 못 불러오면 "다시 불러오기" 칸이 서고, 눌러야 다시 받는다.
 * 그림 설명(대체 글)은 1차에 없다.
 */
export function PhotoBubble({ photos, label, expiredLabel, failLabel, retryLabel, onOpen, onRetry }: PhotoBubbleProps) {
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  if (photos.some((photo) => photo.uri === null)) {
    return (
      <View testID="photo-bubble-expired" accessible accessibilityLabel={expiredLabel} style={styles.placeholder}>
        <Icon name="image" size={PLACEHOLDER_ICON} color="chevron" />
        <Text style={styles.placeholderText}>{expiredLabel}</Text>
      </View>
    );
  }
  if (failed) {
    return (
      <Pressable
        testID="photo-bubble-failed"
        accessibilityRole="button"
        accessibilityLabel={`${failLabel}, ${retryLabel}`}
        onPress={() => {
          setFailed(false);
          setAttempt((n) => n + 1);
          onRetry();
        }}
        style={styles.placeholder}
      >
        <Icon name="refresh" size={PLACEHOLDER_ICON} color="muted" />
        <Text style={styles.placeholderText}>{failLabel}</Text>
        <Text style={styles.retryText}>{retryLabel}</Text>
      </Pressable>
    );
  }
  const count = photos.length;
  const cell = (photo: PhotoBubblePhoto, index: number, box: { width: number; height: number }, extra?: ViewStyle) => (
    <Pressable
      key={`${photo.id}:${attempt}`}
      testID={`photo-bubble-cell-${index}`}
      accessible={false}
      onPress={() => onOpen(index)}
      style={({ pressed }) => [styles.cell, box, extra, pressed ? styles.pressed : null]}
    >
      <Image testID={`photo-bubble-image-${index}`} source={{ uri: photo.uri as string }} accessible={false} resizeMode="cover" onError={() => setFailed(true)} style={styles.image} />
    </Pressable>
  );
  const square = { width: CELL, height: CELL };
  let body;
  if (count === 1) {
    const photo = photos[0] as PhotoBubblePhoto;
    const box = singlePhotoSize(photo.w, photo.h);
    body = (
      <Pressable
        key={`${photo.id}:${attempt}`}
        testID="photo-bubble-cell-0"
        accessible={false}
        onPress={() => onOpen(0)}
        style={({ pressed }) => [styles.single, box, pressed ? styles.pressed : null]}
      >
        <Image testID="photo-bubble-image-0" source={{ uri: photo.uri as string }} accessible={false} resizeMode="cover" onError={() => setFailed(true)} style={styles.image} />
        <View testID="photo-bubble-ring" pointerEvents="none" style={styles.ring} />
      </Pressable>
    );
  } else if (count === 2) {
    body = <View style={styles.grid}>{photos.map((photo, index) => cell(photo, index, { width: CELL, height: TWO_HEIGHT }))}</View>;
  } else if (count === 3) {
    body = (
      <View style={styles.grid}>
        {cell(photos[0] as PhotoBubblePhoto, 0, { width: CELL, height: TALL_HEIGHT })}
        <View style={styles.column}>
          {cell(photos[1] as PhotoBubblePhoto, 1, square)}
          {cell(photos[2] as PhotoBubblePhoto, 2, square)}
        </View>
      </View>
    );
  } else {
    body = (
      <View style={styles.column}>
        <View style={styles.grid}>
          {cell(photos[0] as PhotoBubblePhoto, 0, square)}
          {cell(photos[1] as PhotoBubblePhoto, 1, square)}
        </View>
        <View style={styles.grid}>
          {cell(photos[2] as PhotoBubblePhoto, 2, square)}
          {cell(photos[3] as PhotoBubblePhoto, 3, square)}
        </View>
      </View>
    );
  }
  return (
    <View
      testID="photo-bubble"
      accessible
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityActions={[{ name: "activate" }]}
      onAccessibilityAction={() => onOpen(0)}
      style={styles.wrap}
    >
      {body}
    </View>
  );
}
