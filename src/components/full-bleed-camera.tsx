/**
 * FULL-BLEED CAMERA — gives `CameraView` an explicit pixel width and height once the container
 * is measured, so its size cannot latch as a square.
 *
 * ⚠️ Why: `expo-camera`'s Android `onMeasure` resolves its own size from its child
 * `PreviewView` — under an AT_MOST spec that is `min(child, spec)`, so a first pass whose child
 * measures square latches the view square for its lifetime (nothing changes its style, so Yoga
 * never re-measures it). Measured: a 720 × 720 px surface on a 720 × 1600 px screen. Setting the
 * explicit size also changes the style, which forces the re-measure that unsticks it.
 *
 * ⚠️ The wrapper exists only to be measured: `pointerEvents="none"` keeps the camera
 * touch-transparent (`/burn` depends on it — the whole screen is one `PanResponder`).
 * ⚠️ All THREE camera screens use this (`/capture`, `/burn`, `/clan/scan`); `check:framing` §⑥
 * asserts they do, and that no bare `<CameraView style={absoluteFill}>` exists.
 */

import { CameraView } from 'expo-camera';
import { useCallback, useState, type ComponentProps, type Ref } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';

/** Every prop `expo-camera` accepts, plus the `ref` the two capture screens need. */
type Props = ComponentProps<typeof CameraView> & {
  ref?: Ref<CameraView>;
};

interface Box {
  readonly width: number;
  readonly height: number;
}

export function FullBleedCamera({ style, ref, ...rest }: Props) {
  /**
   * The container's measured box, or `null` before the first layout.
   *
   * ⚠️ `null` MEANS THE CAMERA IS NOT MOUNTED YET — AND THAT IS THE FIX, NOT A
   * CONVENIENCE. Handing the camera an `absoluteFill` for one pass and correcting
   * it afterwards is NOT enough, because `expo-camera` latches the PreviewView
   * from the parent's `measuredWidth/measuredHeight` the moment CameraX adds its
   * own SurfaceView (its init installs a `setOnHierarchyChangeListener` that
   * re-measures and re-lays the PreviewView with EXACTLY specs). If that latch
   * runs while the parent's measured height is a square, the PreviewView is
   * pinned to a square and nothing re-lays it — the parent's own bounds never
   * change again, so `onLayout`'s `if (width != lastWidth || height != lastHeight)`
   * guard never fires.
   *
   * So the camera's FIRST measure must already carry an EXACT height. Mounting it
   * one frame later costs one frame of the screen's own background (a near-black
   * `surface.camera` on every screen that uses this) and removes the race
   * entirely. Measured: the two-pass form still clipped on 2 of 3 runs.
   */
  const [box, setBox] = useState<Box | null>(null);

  const onLayout = useCallback((event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    if (width <= 0 || height <= 0) return;
    // Same size ⇒ same object, so a re-layout cannot loop.
    setBox((previous) => (
      previous !== null && previous.width === width && previous.height === height
        ? previous
        : { width, height }
    ));
  }, []);

  return (
    <View style={StyleSheet.absoluteFill} onLayout={onLayout} pointerEvents="none">
      {box !== null && (
        <CameraView
          {...rest}
          ref={ref}
          style={[style, styles.pinned, { width: box.width, height: box.height }]}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  /**
   * ⚠️ `position: 'absolute'` WITH an explicit width/height, not `absoluteFill`.
   * `absoluteFill` would set `right`/`bottom` to 0 as well, and a node that is
   * over-constrained on both axes is the ambiguity this component exists to
   * remove.
   */
  pinned: { position: 'absolute', left: 0, top: 0 },
});
