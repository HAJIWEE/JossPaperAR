import AVFoundation
import ExpoModulesCore

/**
 * ZoomRange — returns the device's maximum zoom ratio, or 0.0 when it cannot be read (SCRUM-132).
 *
 * ⚠️ iOS has no single zoom ceiling per device: `videoMaxZoomFactor` belongs to the device's
 * active format, so read it AFTER the camera is ready (`src/lib/zoom-range.ts` documents the
 * ordering). `0.0` means "could not read it"; the caller falls back to the assumed constant.
 */
public class ZoomRangeModule: Module {
  public func definition() -> ModuleDefinition {
    Name("ZoomRange")

    AsyncFunction("maxZoomRatio") { (position: String?) -> Double in
      let wanted: AVCaptureDevice.Position = (position == "front") ? .front : .back

      // The wide-angle device is the one a `facing="back"` preview uses; the plain
      // `.video` default is the fallback when that specific device is unavailable.
      guard let device = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: wanted)
        ?? AVCaptureDevice.default(for: .video)
      else {
        return 0
      }

      let maxZoom = device.activeFormat.videoMaxZoomFactor
      guard maxZoom.isFinite, maxZoom > 0 else {
        return 0
      }
      return Double(maxZoom)
    }
  }
}
