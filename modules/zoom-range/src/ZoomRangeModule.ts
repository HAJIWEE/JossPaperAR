import { NativeModule, requireOptionalNativeModule } from 'expo';
import type { ZoomRangePosition } from './ZoomRange.types';

/**
 * ⚠️ `requireOptionalNativeModule`, not `requireNativeModule`: the module is absent in Expo Go
 * and `requireNativeModule` throws. This form returns null and `src/lib/zoom-range.ts` falls back
 * to the documented assumed constant. The module must stay additive: the app is usable without it.
 */
export declare class ZoomRangeModule extends NativeModule<{}> {
  /**
   * The back (or front) camera's real maximum zoom ratio.
   *
   * ⚠️ RESOLVES `0` WHEN IT CANNOT BE READ — deliberately not a plausible ratio, so
   * the caller can tell "no answer" from "an answer". Call it **after the camera is
   * ready**: on iOS the value belongs to the device's active format, which is only
   * committed once a session exists.
   */
  maxZoomRatio(position: ZoomRangePosition): Promise<number>;
}

export default requireOptionalNativeModule<ZoomRangeModule>('ZoomRange');
