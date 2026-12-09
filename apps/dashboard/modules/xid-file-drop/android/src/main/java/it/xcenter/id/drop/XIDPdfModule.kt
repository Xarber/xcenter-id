package it.xcenter.id.drop

import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.pdf.PdfRenderer
import android.net.Uri
import android.os.ParcelFileDescriptor
import android.util.Base64
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.ByteArrayOutputStream
import java.io.File
import kotlin.math.max
import kotlin.math.roundToInt

class XIDPdfModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("XIDPdf")

    View(XIDPdfView::class) {
      Events("onFailure")
      Prop("uri") { view: XIDPdfView, uri: String ->
        view.openDocument(uri)
      }
    }

    AsyncFunction("renderPage") { uri: String, index: Int ->
      val context = appContext.reactContext
        ?: throw IllegalStateException("Application unavailable.")

      val parsed = Uri.parse(uri)
      require(parsed.scheme == "file") { "Invalid PDF location." }

      val file = File(parsed.path ?: "").canonicalFile
      val cache = context.cacheDir.canonicalFile

      require(file.path.startsWith(cache.path + "/xid-preview-")) {
        "Invalid PDF cache location."
      }

      require(file.isFile && file.length() in 1L..134217728L) {
        "Invalid PDF file."
      }

      val descriptor = ParcelFileDescriptor.open(
        file, ParcelFileDescriptor.MODE_READ_ONLY
      )

      val renderer = try {
        PdfRenderer(descriptor)
      } catch (error: Exception) {
        descriptor.close()
        throw error
      }

      renderer.use { pdf ->
        require(index >= 0 && index < pdf.pageCount) {
          "PDF page unavailable."
        }

        pdf.openPage(index).use { page ->
          require(page.width > 0 && page.height > 0) {
            "Invalid PDF page dimensions."
          }

          val scale = 2000.0 / max(page.width, page.height)
          val width = max(1, (page.width * scale).roundToInt())
          val height = max(1, (page.height * scale).roundToInt())

          val bitmap = Bitmap.createBitmap(
            width, height, Bitmap.Config.ARGB_8888
          )

          try {
            bitmap.eraseColor(Color.WHITE)
            page.render(
              bitmap, null, null,
              PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY
            )

            val output = ByteArrayOutputStream()
            check(bitmap.compress(Bitmap.CompressFormat.JPEG, 88, output))

            mapOf(
              "pageCount" to pdf.pageCount,
              "width" to width,
              "height" to height,
              "jpeg" to Base64.encodeToString(
                output.toByteArray(), Base64.NO_WRAP
              )
            )
          } finally {
            bitmap.recycle()
          }
        }
      }
    }
  }
}
