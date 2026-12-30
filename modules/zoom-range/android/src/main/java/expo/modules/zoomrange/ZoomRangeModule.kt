package expo.modules.zoomrange

import android.content.Context
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraManager
import android.os.Build
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * ZoomRange — returns the back camera's maximum zoom ratio, or 0.0 when it cannot be read
 * (SCRUM-132).
 *
 * ⚠️ Reads the same source CameraX does (`CameraCharacteristics.CONTROL_ZOOM_RATIO_RANGE`) — a
 * static capabilities read, so it does not open the camera. `0.0` means "could not read it":
 * the caller falls back to the documented assumed constant. If no back camera is reported the
 * module answers 0 rather than borrowing the front camera's range.
 */
class ZoomRangeModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("ZoomRange")

    AsyncFunction("maxZoomRatio") { position: String? ->
      val wantedFacing = if (position == "front") {
        CameraCharacteristics.LENS_FACING_FRONT
      } else {
        CameraCharacteristics.LENS_FACING_BACK
      }

      val context: Context = appContext.reactContext ?: return@AsyncFunction 0.0
      val manager = context.getSystemService(Context.CAMERA_SERVICE) as? CameraManager
        ?: return@AsyncFunction 0.0

      for (id in manager.cameraIdList) {
        val characteristics = try {
          manager.getCameraCharacteristics(id)
        } catch (error: Throwable) {
          // A camera can disappear mid-enumeration; skip it rather than fail the read.
          continue
        }

        if (characteristics.get(CameraCharacteristics.LENS_FACING) != wantedFacing) {
          continue
        }

        // API 30+ — the ratio range CameraX itself reports. This is the exact answer.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
          val upper = characteristics.get(CameraCharacteristics.CONTROL_ZOOM_RATIO_RANGE)?.upper ?: 0f
          if (upper > 0f) return@AsyncFunction upper.toDouble()
        }

        // Below API 30 there is no zoom-RATIO range; the digital-zoom ceiling is the
        // nearest equivalent, and it is what CameraX itself falls back to.
        val digital = characteristics.get(CameraCharacteristics.SCALER_AVAILABLE_MAX_DIGITAL_ZOOM) ?: 0f
        if (digital > 0f) return@AsyncFunction digital.toDouble()
      }

      0.0
    }
  }
}
