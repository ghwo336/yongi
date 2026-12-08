import { useContext, useEffect, useRef, useState } from "react";
import type { ComponentRef } from "react";
import { AccessibilityInfo, Image, Pressable, ScrollView, View, findNodeHandle, useWindowDimensions } from "react-native";
import type { LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent } from "react-native";
import { GestureDetector, GestureHandlerRootView, usePanGesture, usePinchGesture, useSimultaneousGestures, useTapGesture } from "react-native-gesture-handler";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import { Text } from "../../Text";
import { Icon } from "../../base/Icon";
import {
  CLOSE_ICON,
  DISMISS_DISTANCE,
  DISMISS_VELOCITY,
  DOUBLE_TAP_SCALE,
  MAX_SCALE,
  TOP_FALLBACK,
  ZOOM_MS,
  styles,
} from "./PhotoViewer.styles";

export type PhotoViewerPhoto = { id: string; uri: string; w: number; h: number };

export type PhotoViewerProps = {
  photos: PhotoViewerPhoto[];
  index: number;
  onIndexChange: (index: number) => void;
  /** "12월 8일 오후 12:10" */
  sentAtLabel: string;
  /** "닫기" */
  closeLabel: string;
  /** "2 / 3" */
  counterLabel: (i: number, n: number) => string;
  onClose: () => void;
};

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

type ZoomPageProps = {
  photo: PhotoViewerPhoto;
  width: number;
  onZoomChange: (zoomed: boolean) => void;
  onClose: () => void;
  reduced: boolean;
};

/**
 * 사진 한 쪽. 두 손가락 키우기 (최대 3배), 두 번 탭 (2배, 다시 두 번 탭하면 원래대로), 키운 동안 끌기,
 * 키우지 않았을 때 아래로 쓸어 닫기. 제스처 콜백은 JS에서 돌려 공유값만 바꾼다.
 */
function ZoomPage({ photo, width, onZoomChange, onClose, reduced }: ZoomPageProps) {
  const scale = useSharedValue(1);
  const savedScale = useSharedValue(1);
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const savedTx = useSharedValue(0);
  const savedTy = useSharedValue(0);
  const area = useRef({ w: width, h: width });
  const [zoomed, setZoomed] = useState(false);
  const ms = reduced ? 0 : ZOOM_MS;
  const fitHeight = width * (photo.h / Math.max(photo.w, 1));

  const setZoom = (next: boolean) => {
    setZoomed(next);
    onZoomChange(next);
  };
  /** 키운 사진이 화면 밖으로 나간 만큼만 끌 수 있다 */
  const bounds = (s: number) => {
    const shownHeight = Math.min(fitHeight, area.current.h);
    return { x: Math.max(0, (width * s - area.current.w) / 2), y: Math.max(0, (shownHeight * s - area.current.h) / 2) };
  };
  const reset = () => {
    scale.value = withTiming(1, { duration: ms });
    tx.value = withTiming(0, { duration: ms });
    ty.value = withTiming(0, { duration: ms });
    savedScale.value = 1;
    savedTx.value = 0;
    savedTy.value = 0;
    setZoom(false);
  };

  const pinch = usePinchGesture({
    runOnJS: true,
    onUpdate: (event) => {
      scale.value = clamp(savedScale.value * event.scale, 1, MAX_SCALE);
    },
    onDeactivate: () => {
      if (scale.value <= 1.02) {
        reset();
        return;
      }
      savedScale.value = scale.value;
      const b = bounds(scale.value);
      tx.value = clamp(tx.value, -b.x, b.x);
      ty.value = clamp(ty.value, -b.y, b.y);
      savedTx.value = tx.value;
      savedTy.value = ty.value;
      setZoom(true);
    },
  });
  const doubleTap = useTapGesture({
    runOnJS: true,
    numberOfTaps: 2,
    onDeactivate: (event) => {
      if (event.canceled) return;
      if (savedScale.value > 1) {
        reset();
        return;
      }
      scale.value = withTiming(DOUBLE_TAP_SCALE, { duration: ms });
      savedScale.value = DOUBLE_TAP_SCALE;
      setZoom(true);
    },
  });
  const drag = usePanGesture({
    runOnJS: true,
    enabled: zoomed,
    minPointers: 1,
    onUpdate: (event) => {
      const b = bounds(scale.value);
      tx.value = clamp(savedTx.value + event.translationX, -b.x, b.x);
      ty.value = clamp(savedTy.value + event.translationY, -b.y, b.y);
    },
    onDeactivate: () => {
      savedTx.value = tx.value;
      savedTy.value = ty.value;
    },
  });
  const dismiss = usePanGesture({
    runOnJS: true,
    enabled: !zoomed,
    activeOffsetY: 12,
    failOffsetX: [-12, 12],
    onUpdate: (event) => {
      ty.value = Math.max(0, event.translationY);
    },
    onDeactivate: (event) => {
      if (event.translationY > DISMISS_DISTANCE || event.velocityY > DISMISS_VELOCITY) {
        onClose();
        return;
      }
      ty.value = reduced ? 0 : withSpring(0);
    },
  });
  const gesture = useSimultaneousGestures(pinch, drag, dismiss, doubleTap);
  const animated = useAnimatedStyle(() => ({
    transform: [{ translateX: tx.value }, { translateY: ty.value }, { scale: scale.value }],
  }));
  const onLayout = (event: LayoutChangeEvent) => {
    area.current = { w: event.nativeEvent.layout.width, h: event.nativeEvent.layout.height };
  };

  return (
    <View style={[styles.page, { width }]} onLayout={onLayout}>
      <GestureDetector gesture={gesture}>
        <Animated.View testID="photo-viewer-zoom" style={[styles.page, { width }, animated]}>
          <Image testID="photo-viewer-image" source={{ uri: photo.uri }} accessible={false} resizeMode="contain" style={styles.image} />
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

/**
 * 사진 크게 보기: 검정 전체 화면. 닫기, "i / n", 좌우 넘기기, 키우기, 아래로 쓸어 닫기. 저장과 공유는 1차에 없다.
 * 한 장이면 점과 숫자를 그리지 않는다. 열리면 초점이 닫기로 간다. 동작 줄이기면 넘김과 키우기가 바로 바뀐다.
 * 키운 동안은 좌우 넘기기를 막는다 (끝에서만 넘기기는 아직 없다).
 */
export function PhotoViewer({ photos, index, onIndexChange, sentAtLabel, closeLabel, counterLabel, onClose }: PhotoViewerProps) {
  const { width } = useWindowDimensions();
  const insets = useContext(SafeAreaInsetsContext);
  const reduced = useReducedMotion();
  const pager = useRef<ComponentRef<typeof ScrollView>>(null);
  const closeRef = useRef<ComponentRef<typeof View>>(null);
  const current = useRef(index);
  const [zoomed, setZoomed] = useState(false);
  const many = photos.length > 1;
  const top = insets && insets.top > 0 ? insets.top : TOP_FALLBACK;

  useEffect(() => {
    const node = closeRef.current ? findNodeHandle(closeRef.current) : null;
    if (node) AccessibilityInfo.setAccessibilityFocus(node);
  }, []);

  useEffect(() => {
    if (current.current === index) return;
    current.current = index;
    setZoomed(false);
    pager.current?.scrollTo({ x: index * width, y: 0, animated: !reduced });
  }, [index, width, reduced]);

  const onEnd = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const next = clamp(Math.round(event.nativeEvent.contentOffset.x / Math.max(width, 1)), 0, photos.length - 1);
    if (next === current.current) return;
    current.current = next;
    setZoomed(false);
    onIndexChange(next);
  };

  return (
    <GestureHandlerRootView testID="photo-viewer" style={styles.root}>
      <View
        style={styles.gesture}
        accessibilityRole={many ? "adjustable" : undefined}
        accessibilityLabel={many ? counterLabel(index + 1, photos.length) : undefined}
        accessibilityActions={many ? [{ name: "increment" }, { name: "decrement" }] : undefined}
        onAccessibilityAction={(event) => {
          const delta = event.nativeEvent.actionName === "increment" ? 1 : event.nativeEvent.actionName === "decrement" ? -1 : 0;
          const next = clamp(index + delta, 0, photos.length - 1);
          if (next !== index) onIndexChange(next);
        }}
      >
        <View style={[styles.top, { paddingTop: top }]}>
          <Pressable ref={closeRef} testID="photo-viewer-close" accessibilityRole="button" accessibilityLabel={closeLabel} onPress={onClose} style={styles.close}>
            <Icon name="close" size={CLOSE_ICON} color="bg" />
          </Pressable>
          {many ? (
            <Text testID="photo-viewer-counter" accessible={false} style={styles.counter}>
              {counterLabel(index + 1, photos.length)}
            </Text>
          ) : (
            <View style={styles.counter} />
          )}
          <View style={styles.spacer} />
        </View>
        <ScrollView
          ref={pager}
          testID="photo-viewer-pager"
          horizontal
          pagingEnabled
          scrollEnabled={!zoomed && many}
          showsHorizontalScrollIndicator={false}
          contentOffset={{ x: index * width, y: 0 }}
          onMomentumScrollEnd={onEnd}
          style={styles.pager}
        >
          {photos.map((photo) => (
            <ZoomPage key={photo.id} photo={photo} width={width} onZoomChange={setZoomed} onClose={onClose} reduced={reduced} />
          ))}
        </ScrollView>
        <View style={styles.bottom}>
          {many ? (
            <View testID="photo-viewer-dots" style={styles.dots}>
              {photos.map((photo, position) => (
                <View key={photo.id} testID="photo-viewer-dot" style={[styles.dot, position === index ? null : styles.dotDim]} />
              ))}
            </View>
          ) : null}
          <Text style={styles.sentAt}>{sentAtLabel}</Text>
        </View>
      </View>
    </GestureHandlerRootView>
  );
}
