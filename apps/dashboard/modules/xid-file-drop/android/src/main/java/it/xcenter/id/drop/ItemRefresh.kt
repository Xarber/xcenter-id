package it.xcenter.id.drop

import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.ComponentName
import android.content.Context
import android.os.Build
import java.net.URL
import javax.net.ssl.HttpsURLConnection
import org.json.JSONObject

class ItemRefresh : JobService() {
  companion object {
    fun schedule(context: Context, endpoint: String, ticket: String) {
      require(URL(endpoint).protocol == "https" && ticket.length == 43)
      val settings = android.os.PersistableBundle()
      settings.putString("endpoint", endpoint)
      settings.putString("ticket", ticket)
      val job = JobInfo.Builder(841706, ComponentName(context, ItemRefresh::class.java))
        .setExtras(settings).setPeriodic(900000L).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).build()
      check(requireNotNull(context.getSystemService(JobScheduler::class.java)).schedule(job) == JobScheduler.RESULT_SUCCESS)
    }
  }
  private var worker: Thread? = null
  override fun onStartJob(params: JobParameters): Boolean {
    worker = Thread {
      try {
        val conn = URL(requireNotNull(params.extras.getString("endpoint"))).openConnection() as HttpsURLConnection
        conn.instanceFollowRedirects = false
        conn.requestMethod = "POST"
        conn.doOutput = true
        conn.connectTimeout = 8000
        conn.readTimeout = 8000
        conn.setRequestProperty("Content-Type","application/json")
        try {
          conn.outputStream.use { it.write(JSONObject().put("action","poll").put("ticket",params.extras.getString("ticket")).toString().toByteArray()) }
          if (conn.responseCode == 401) requireNotNull(getSystemService(JobScheduler::class.java)).cancel(params.jobId)
          if (conn.responseCode == 200 && JSONObject(conn.inputStream.bufferedReader().use { it.readText() }).optBoolean("pending") && !Thread.currentThread().isInterrupted) {
            val manager = requireNotNull(getSystemService(NotificationManager::class.java))
            val channel = "tracked-items"
            if (Build.VERSION.SDK_INT >= 26) manager.createNotificationChannel(NotificationChannel(channel,"Tracked items",NotificationManager.IMPORTANCE_DEFAULT))
            val builder = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(this,channel) else Notification.Builder(this)
            manager.notify(841706,builder.setSmallIcon(android.R.drawable.ic_dialog_info).setContentTitle("X-Center ID").setContentText("You have an account or tracked item update.").setAutoCancel(true).build())
          }
        } finally { conn.disconnect() }
      } catch (_: Exception) {
        // The next scheduled refresh can retry transient failures.
      } finally { if (!Thread.currentThread().isInterrupted) jobFinished(params,false) }
    }.also { it.start() }
    return true
  }
  override fun onStopJob(params: JobParameters): Boolean {
    worker?.interrupt()
    return false
  }
}
