package it.xcenter.id.drop

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.pdf.PdfRenderer
import android.net.Uri
import android.os.ParcelFileDescriptor
import android.util.LruCache
import android.view.GestureDetector
import android.view.MotionEvent
import android.view.ScaleGestureDetector
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView
import java.io.File
import java.util.concurrent.Executors
import java.util.concurrent.ExecutorService
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

class XIDPdfView(
  context: Context,
  appContext: AppContext
) : ExpoView(context, appContext) {

  private val onFailure by EventDispatcher()

  private var currentUri = ""
  private var document: File? = null
  private var generation = 0
  private var worker: ExecutorService? = null
  private var rendering = false
  private var failed = false

  private data class Page(
    val top: Float,
    val ratio: Float
  )

  private var pages = emptyList<Page>()
  private var documentHeight = 0f

  private val cache = object : LruCache<Int, Bitmap>(24 * 1024 * 1024) {
    override fun sizeOf(key: Int, bitmap: Bitmap): Int =
      bitmap.allocationByteCount
  }

  private val bitmapPaint = Paint(
    Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG
  )

  private val backgroundPaint = Paint().apply {
    color = Color.WHITE
  }

  private var zoom = 1f
  private var offsetX = 0f
  private var offsetY = 0f

  private val pageWidth: Float
    get() = width.toFloat() * zoom

  private val pageGap = 0.018f

  private val scaleDetector = ScaleGestureDetector(
    context,
    object : ScaleGestureDetector.SimpleOnScaleGestureListener() {
      override fun onScale(detector: ScaleGestureDetector): Boolean {
        changeZoom(
          zoom * detector.scaleFactor,
          detector.focusX,
          detector.focusY
        )
        return true
      }
    }
  )

  private val gestureDetector = GestureDetector(
    context,
    object : GestureDetector.SimpleOnGestureListener() {

      override fun onDown(event: MotionEvent): Boolean = true

      override fun onScroll(
        first: MotionEvent?,
        current: MotionEvent,
        distanceX: Float,
        distanceY: Float
      ): Boolean {
        if (scaleDetector.isInProgress) return true

        offsetX += distanceX
        offsetY += distanceY
        clampOffsets()
        invalidate()

        return true
      }

      override fun onDoubleTap(event: MotionEvent): Boolean {
        changeZoom(
          if (zoom > 1.05f) 1f else 2.5f,
          event.x,
          event.y
        )
        return true
      }

      override fun onSingleTapUp(event: MotionEvent): Boolean {
        performClick()
        return true
      }
    }
  )

  init {
    setWillNotDraw(false)
    isClickable = true
    isFocusable = true
    contentDescription = "PDF document"
  }

  override fun performClick(): Boolean {
    super.performClick()
    return true
  }

  private fun clampOffsets() {
    offsetX = offsetX.coerceIn(
      0f,
      max(0f, pageWidth - width)
    )

    offsetY = offsetY.coerceIn(
      0f,
      max(0f, documentHeight * pageWidth - height)
    )
  }

  private fun changeZoom(
    requested: Float,
    focusX: Float,
    focusY: Float
  ) {
    if (!requested.isFinite()) return

    val previous = zoom
    zoom = requested.coerceIn(1f, 4f)
    val ratio = zoom / previous

    offsetX = (offsetX + focusX) * ratio - focusX
    offsetY = (offsetY + focusY) * ratio - focusY

    clampOffsets()
    invalidate()
  }

  override fun onTouchEvent(event: MotionEvent): Boolean {
    if (pages.isEmpty()) return false

    if (event.actionMasked == MotionEvent.ACTION_DOWN) {
      parent?.requestDisallowInterceptTouchEvent(true)
    }

    scaleDetector.onTouchEvent(event)

    if (!scaleDetector.isInProgress) {
      gestureDetector.onTouchEvent(event)
    }

    if (
      event.actionMasked == MotionEvent.ACTION_UP ||
      event.actionMasked == MotionEvent.ACTION_CANCEL
    ) {
      parent?.requestDisallowInterceptTouchEvent(false)
    }

    return true
  }

  override fun onSizeChanged(
    w: Int, h: Int, oldw: Int, oldh: Int
  ) {
    super.onSizeChanged(w, h, oldw, oldh)

    // Preserve the approximate reading position on rotation.
    if (oldw > 0) {
      val ratio = w.toFloat() / oldw.toFloat()
      offsetX *= ratio
      offsetY *= ratio
    }

    clampOffsets()
    invalidate()
  }

  fun openDocument(uri: String) {
    if (uri == currentUri && worker != null) return

    currentUri = uri
    startDocument()
  }

  private fun closeDocument() {
    generation++
    worker?.shutdownNow()
    worker = null
    document = null
    rendering = false
    failed = false
    pages = emptyList()
    documentHeight = 0f
    cache.evictAll()
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()

    if (currentUri.isNotEmpty() && worker == null) {
      startDocument()
    }
  }

  override fun onDetachedFromWindow() {
    closeDocument()
    super.onDetachedFromWindow()
  }

  private fun checkedFile(uri: String): File {
    val parsed = Uri.parse(uri)

    require(parsed.scheme == "file")
    require(parsed.authority.isNullOrEmpty())

    val file = File(parsed.path ?: "").canonicalFile
    val cacheRoot = context.cacheDir.canonicalFile
    val parent = file.parentFile

    require(parent?.parentFile == cacheRoot)
    require(parent?.name?.matches(
      Regex("xid-preview-[0-9a-fA-F-]{36}")
    ) == true)
    require(file.name == "document.pdf")
    require(file.isFile)
    require(file.length() in 1L..134217728L)

    return file
  }

  private fun <T> withPdf(
    file: File,
    action: (PdfRenderer) -> T
  ): T {
    val descriptor = ParcelFileDescriptor.open(
      file,
      ParcelFileDescriptor.MODE_READ_ONLY
    )

    val renderer = try {
      PdfRenderer(descriptor)
    } catch (error: Exception) {
      descriptor.close()
      throw error
    }

    return renderer.use(action)
  }

  private fun fail(message: String) {
    failed = true
    rendering = false
    onFailure(mapOf("message" to message))
    invalidate()
  }

  private fun startDocument() {
    closeDocument()

    zoom = 1f
    offsetX = 0f
    offsetY = 0f

    if (currentUri.isEmpty()) return

    val file = try {
      checkedFile(currentUri)
    } catch (_: Exception) {
      fail("Invalid or unavailable PDF file.")
      return
    }

    document = file

    val revision = generation
    val executor = Executors.newSingleThreadExecutor()

    worker = executor

    executor.execute {
      try {
        val result = withPdf(file) { pdf ->
          require(pdf.pageCount in 1..5000)

          var top = 0f

          val layout = ArrayList<Page>(pdf.pageCount)

          for (index in 0 until pdf.pageCount) {
            if (Thread.currentThread().isInterrupted) {
              throw InterruptedException()
            }

            val ratio = pdf.openPage(index).use { page ->
              require(page.width > 0 && page.height > 0)
              page.height.toFloat() / page.width.toFloat()
            }

            require(ratio.isFinite() && ratio in 0.01f..100f)

            layout.add(Page(top, ratio))
            top += ratio + pageGap
          }

          Pair(layout, max(0f, top - pageGap))
        }

        post {
          if (generation == revision) {
            pages = result.first
            documentHeight = result.second
            clampOffsets()
            invalidate()
          }
        }
      } catch (_: Exception) {
        post {
          if (generation == revision) {
            fail("This PDF could not be opened.")
          }
        }
      }
    }
  }

  private fun renderPage(index: Int) {
    if (rendering || failed || cache.get(index) != null) {
      return
    }

    val executor = worker ?: return
    val file = document ?: return
    val revision = generation

    rendering = true

    executor.execute {
      try {
        val bitmap = withPdf(file) { pdf ->
          pdf.openPage(index).use { page ->
            val scale = min(
              4.0,
              2000.0 / max(page.width, page.height)
            )

            val w = max(1, (page.width * scale).roundToInt())
            val h = max(1, (page.height * scale).roundToInt())

            val image = Bitmap.createBitmap(
              w, h, Bitmap.Config.ARGB_8888
            )

            try {
              image.eraseColor(Color.WHITE)

              page.render(
                image,
                null,
                null,
                PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY
              )

              image
            } catch (error: Exception) {
              image.recycle()
              throw error
            }
          }
        }

        post {
          if (generation != revision) {
            bitmap.recycle()
          } else {
            cache.put(index, bitmap)
            rendering = false
            invalidate()
          }
        }
      } catch (_: Exception) {
        post {
          if (generation == revision) {
            fail("Could not render a PDF page.")
          }
        }
      }
    }
  }

  override fun onDraw(canvas: Canvas) {
    super.onDraw(canvas)

    canvas.drawColor(Color.rgb(226, 228, 232))

    if (pages.isEmpty() || width <= 0 || failed) return

    val w = pageWidth

    var missing: Int? = null

    for ((index, page) in pages.withIndex()) {
      val top = page.top * w - offsetY
      val bottom = top + page.ratio * w

      if (bottom < 0f) continue
      if (top > height.toFloat()) break

      val destination = RectF(
        -offsetX,
        top,
        w - offsetX,
        bottom
      )

      canvas.drawRect(destination, backgroundPaint)

      val bitmap = cache.get(index)

      if (bitmap == null) {
        if (missing == null) missing = index
      } else {
        canvas.drawBitmap(
          bitmap,
          null,
          destination,
          bitmapPaint
        )
      }
    }

    // One outstanding render at a time, keeping work bounded
    // even during rapid scrolling and zoom gestures.
    missing?.let { renderPage(it) }
  }
}
