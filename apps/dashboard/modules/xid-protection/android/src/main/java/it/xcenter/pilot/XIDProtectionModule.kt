// SPDX-License-Identifier: AGPL-3.0-only
package it.xcenter.pilot

import android.app.KeyguardManager
import android.os.Build
import android.util.Base64
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.security.MessageDigest
import java.security.SecureRandom

// There is deliberately no method to select an origin, name an account,
// send arbitrary data to custody or obtain any secret or decrypted result.
class XIDProtectionModule : Module() {
  private val guard = Any()
  private var generation = 0L
  private var proof: ByteArray? = null
  private var channel: AndroidVaultChannel? = null
  private val issuer = "https://id.xcenter.it"

  private fun supported() = Build.VERSION.SDK_INT >= 31 &&
    appContext.reactContext?.getSystemService(KeyguardManager::class.java)?.isDeviceSecure == true

  private fun close() {
    val old = synchronized(guard) {
      generation++
      proof?.fill(0)
      proof = null
      channel.also { channel = null }
    }
    old?.close()
  }

  override fun definition() = ModuleDefinition {
    Name("XIDProtection")

    Function("supported") { supported() }

    AsyncFunction("challenge") {
      check(supported())
      val bytes = ByteArray(32).apply { SecureRandom().nextBytes(this) }
      synchronized(guard) {
        check(channel?.isOpen() != true)
        generation++
        proof?.fill(0)
        proof = bytes
        Base64.encodeToString(MessageDigest.getInstance("SHA-256").digest(bytes),
          Base64.URL_SAFE or Base64.NO_PADDING or Base64.NO_WRAP)
      }
    }

    AsyncFunction("present") { promise: Promise ->
      val (bytes, id) = synchronized(guard) {
        val secret = proof
        proof = null
        Pair(secret, generation)
      }
      val activity = appContext.currentActivity
      if (activity == null || bytes == null || !supported()) {
        bytes?.fill(0)
        promise.resolve(false)
      } else {
        try {
          val granted = AndroidVaultChannel.redeem(issuer, bytes) { synchronized(guard) { id == generation } }
          activity.runOnUiThread {
            try {
              synchronized(guard) {
                check(generation == id && channel?.isOpen() != true)
                channel = granted
              }
              ProtectedDeviceScreen.show(activity, granted)
              promise.resolve(true)
            } catch (_: Exception) {
              granted.close()
              promise.resolve(false)
            }
          }
        } catch (_: Exception) {
          promise.resolve(false)
        } finally {
          bytes.fill(0)
        }
      }
    }
    Function("lock") { close() }
    OnActivityEntersBackground { close() }
    OnDestroy { close() }
  }
}
