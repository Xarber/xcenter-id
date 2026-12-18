// SPDX-License-Identifier: AGPL-3.0-only
package it.xcenter.id.drop

import android.content.Context
import android.location.LocationManager
import android.os.Handler
import android.os.Looper
import android.webkit.*
import android.view.ViewGroup
import androidx.core.location.LocationManagerCompat
import androidx.core.content.ContextCompat
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.views.ExpoView

class XIDItemMapModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("XIDItemMap")
    View(ItemMapView::class) {
      Prop("point") { view: ItemMapView, point: List<Double> -> view.show(point) }
    }
    AsyncFunction("locate") { promise: Promise ->
      val context = requireNotNull(appContext.reactContext)
      val manager = context.getSystemService(Context.LOCATION_SERVICE) as LocationManager
      val provider = listOf(LocationManager.NETWORK_PROVIDER, LocationManager.GPS_PROVIDER)
        .firstOrNull { manager.isProviderEnabled(it) } ?: error("No location provider")
      val cancel = androidx.core.os.CancellationSignal()
      val finished = java.util.concurrent.atomic.AtomicBoolean()
      Handler(Looper.getMainLooper()).postDelayed({
        if (finished.compareAndSet(false,true)) {
          cancel.cancel()
          promise.reject("TIMEOUT","Location timed out",null)
        }
      }, 25000)
      LocationManagerCompat.getCurrentLocation(manager, provider, cancel, ContextCompat.getMainExecutor(context)) { fix ->
        if (finished.compareAndSet(false,true)) {
          if (fix == null || kotlin.math.abs(System.currentTimeMillis()-fix.time)>60000)
            promise.reject("NO_FIX","No current location",null)
          else promise.resolve(listOf(fix.latitude,fix.longitude))
        }
      }
    }
  }
}

class ItemMapView(context: Context, appContext: AppContext) : ExpoView(context,appContext) {
  private val map = WebView(context)
  private var previous: List<Double>? = null
  init {
    map.settings.apply {
      allowFileAccess=false
      allowContentAccess=false
      setGeolocationEnabled(false)
      javaScriptEnabled=true
    }
    map.webViewClient=object: WebViewClient() {
      override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) = true
    }
    addView(map,ViewGroup.LayoutParams(-1,-1))
  }
  fun show(point: List<Double>) {
    if(point==previous || point.size!=2)return
    val (lat,lon)=point
    if(lat !in -90.0..90.0 || lon !in -180.0..180.0)return
    previous=point
    map.loadUrl("https://www.openstreetmap.org/export/embed.html?bbox="+
      (lon-0.008)+","+(lat-0.005)+","+(lon+0.008)+","+(lat+0.005)+"&layer=mapnik&marker="+lat+","+lon)
  }
}
