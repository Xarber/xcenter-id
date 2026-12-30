package it.xcenter.id.drop

import android.content.Context
import android.net.Uri
import android.provider.OpenableColumns
import android.system.Os
import android.view.DragEvent
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView
import java.io.File
import java.util.UUID

class XIDFileDropModule : Module() {
  private fun offlineDirectory(owner: String): File {
    require(owner.matches(Regex("[a-f0-9-]{36}")))
    val context = requireNotNull(appContext.reactContext)
    // Android may alias the app data directory. Resolve only the OS-owned
    // parent, then reject links beneath it before creating any children.
    val root = File(context.noBackupFilesDir.canonicalFile, "xcenter-offline")
    val directory = File(root, owner)
    require(root.canonicalFile == root && directory.canonicalFile == directory)
    if (!directory.isDirectory) directory.mkdirs() // Concurrent readers can create it first.
    require(directory.isDirectory && directory.canonicalFile == directory)
    return directory
  }

  override fun definition() = ModuleDefinition {
    Name("XIDFileDrop")

    AsyncFunction("scheduleItemAlerts") { endpoint: String, ticket: String ->
      ItemRefresh.schedule(requireNotNull(appContext.reactContext), endpoint, ticket)
    }

    AsyncFunction("postItemAlert") { body: String ->
      val context = requireNotNull(appContext.reactContext)
      val manager = requireNotNull(context.getSystemService(android.app.NotificationManager::class.java))
      val channel = "tracked-items"
      if (android.os.Build.VERSION.SDK_INT >= 26) {
        manager.createNotificationChannel(android.app.NotificationChannel(channel, "Tracked items", android.app.NotificationManager.IMPORTANCE_DEFAULT))
      }
      if (!manager.areNotificationsEnabled()) return@AsyncFunction false
      val builder = if (android.os.Build.VERSION.SDK_INT >= 26) android.app.Notification.Builder(context, channel) else android.app.Notification.Builder(context)
      manager.notify(UUID.randomUUID().hashCode(), builder.setContentTitle("X-Center ID")
        .setContentText(body).setSmallIcon(android.R.drawable.ic_dialog_info).setAutoCancel(true).build())
      true
    }

    Function("getBuildIdentity") {
      val context = appContext.reactContext

      if (context == null) {
        mapOf(
          "revision" to "",
          "version" to "",
          "build" to ""
        )
      } else {
        val revision = try {
          context.assets.open("xid-binary-revision.txt")
            .bufferedReader()
            .use { it.readText().trim() }
        } catch (_: Exception) {
          ""
        }

        val info = context.packageManager.getPackageInfo(
          context.packageName, 0
        )

        @Suppress("DEPRECATION")
        val build = if (
          android.os.Build.VERSION.SDK_INT >= 28
        ) {
          info.longVersionCode.toString()
        } else {
          info.versionCode.toString()
        }

        mapOf(
          "revision" to revision,
          "version" to (info.versionName ?: ""),
          "build" to build
        )
      }
    }

    AsyncFunction("offlineDirectory") { owner: String ->
      Uri.fromFile(offlineDirectory(owner)).toString()
    }

    AsyncFunction("commitOfflineFile") { owner: String, temporary: String, destination: String ->
      val directory = offlineDirectory(owner)
      require(temporary.matches(Regex("pending-[a-f0-9-]{36}")))
      require(destination.matches(Regex("""[a-f0-9-]{36}(-[a-f0-9]{64}\.(mp3|m4a|aac|ogg|flac|aiff|jpg|bin)|\.json)""")))
      val source = File(directory, temporary)
      val target = File(directory, destination)
      require(source.isFile && source.canonicalFile == source.absoluteFile && target.canonicalFile == target.absoluteFile)
      Os.rename(source.absolutePath, target.absolutePath)
    }

    View(XIDFileDropView::class) {
      Events("onFile", "onFailure", "onDrag")
      GroupView<XIDFileDropView> {}
      Prop("maxBytes") { view: XIDFileDropView, value: Double -> view.maxBytes = value.coerceAtLeast(0.0) }
    }
  }
}

class XIDFileDropView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  private val onFile by EventDispatcher()
  private val onFailure by EventDispatcher()
  private val onDrag by EventDispatcher()
  var maxBytes: Double = 0.0
  private var copying = false

  init {
    setOnDragListener { _, event ->
      when (event.action) {
        DragEvent.ACTION_DRAG_STARTED -> { val allowed = !copying && maxBytes > 0; if (allowed) onDrag(mapOf("active" to true)); allowed }
        DragEvent.ACTION_DRAG_ENDED -> { onDrag(mapOf("active" to false)); true }
        DragEvent.ACTION_DROP -> {
          if (copying) return@setOnDragListener false
          copying = true
          onDrag(mapOf("active" to false))
          val permission = appContext.currentActivity?.requestDragAndDropPermissions(event)
          val data = event.clipData
          val uris = (0 until minOf(data?.itemCount ?: 0, 100)).mapNotNull { data?.getItemAt(it)?.uri }.filter { it.scheme == "content" }
          val limit = minOf(maxBytes.toLong(), (context.cacheDir.usableSpace - 32L * 1024 * 1024).coerceAtLeast(0))
          Thread {
            var remaining = limit
            try {
              for (uri in uris) {
                var target: File? = null
                try {
                  val details = context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)
                  val name = details?.use { if (it.moveToFirst()) it.getString(0) else null } ?: "Dropped file"
                  val file = File(context.cacheDir, "xid-drop-" + UUID.randomUUID())
                  target = file
                  val input = context.contentResolver.openInputStream(uri) ?: throw IllegalStateException("File unavailable")
                  input.use { source ->
                    file.outputStream().use { output ->
                      val buffer = ByteArray(65536)
                      while (true) {
                        val count = source.read(buffer)
                        if (count < 0) break
                        remaining -= count
                        if (remaining < 0) throw IllegalStateException("Storage limit exceeded")
                        output.write(buffer, 0, count)
                      }
                    }
                  }
                  post {
                    if (isAttachedToWindow) onFile(mapOf("uri" to Uri.fromFile(file).toString(), "name" to name))
                    else file.delete()
                  }
                } catch (_: Exception) {
                  target?.delete()
                  post { if (isAttachedToWindow) onFailure(mapOf("message" to "Could not read the dropped file or storage limit exceeded.")) }
                }
              }
            } finally {
              permission?.release()
              post { copying = false }
            }
          }.start()
          true
        }
        else -> true
      }
    }
  }
}
