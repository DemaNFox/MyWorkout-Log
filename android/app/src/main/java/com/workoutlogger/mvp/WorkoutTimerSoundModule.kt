package com.workoutlogger.mvp

import android.app.Activity
import android.app.NotificationManager
import android.content.Intent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.IntentFilter
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import android.os.SystemClock
import android.provider.Settings
import com.facebook.react.bridge.ActivityEventListener
import com.facebook.react.bridge.BaseActivityEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.WritableNativeMap
import com.facebook.react.modules.core.DeviceEventManagerModule
import androidx.core.content.ContextCompat

class WorkoutTimerSoundModule(private val reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  private var pendingPromise: Promise? = null
  private var listenerCount = 0
  private val timerAlertStoppedReceiver = object : BroadcastReceiver() {
    override fun onReceive(context: Context?, intent: Intent?) {
      if (intent?.action != WorkoutTimerAlertService.ACTION_ALERT_STOPPED || listenerCount <= 0) {
        return
      }
      reactContext
        .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
        .emit(TIMER_ALERT_STOPPED_EVENT, null)
    }
  }
  private val activityEventListener: ActivityEventListener = object : BaseActivityEventListener() {
    override fun onActivityResult(activity: Activity?, requestCode: Int, resultCode: Int, data: Intent?) {
      if (requestCode != ringtonePickerRequestCode) {
        return
      }

      val promise = pendingPromise ?: return
      pendingPromise = null

      if (resultCode != Activity.RESULT_OK) {
        promise.resolve(soundResult(null, null))
        return
      }

      val uri = data?.getParcelableExtra<Uri>(RingtoneManager.EXTRA_RINGTONE_PICKED_URI)
      val title = uri?.let { RingtoneManager.getRingtone(reactContext, it)?.getTitle(reactContext) }
      promise.resolve(soundResult(uri?.toString(), title))
    }
  }

  init {
    reactContext.addActivityEventListener(activityEventListener)
    ContextCompat.registerReceiver(
      reactContext,
      timerAlertStoppedReceiver,
      IntentFilter(WorkoutTimerAlertService.ACTION_ALERT_STOPPED),
      ContextCompat.RECEIVER_NOT_EXPORTED,
    )
  }

  override fun getName(): String = "WorkoutTimerSound"

  override fun invalidate() {
    runCatching { reactContext.unregisterReceiver(timerAlertStoppedReceiver) }
    reactContext.removeActivityEventListener(activityEventListener)
    super.invalidate()
  }

  @ReactMethod
  fun addListener(eventName: String) {
    if (eventName == TIMER_ALERT_STOPPED_EVENT) {
      listenerCount += 1
    }
  }

  @ReactMethod
  fun removeListeners(count: Double) {
    listenerCount = (listenerCount - count.toInt()).coerceAtLeast(0)
  }


  @ReactMethod
  fun isTimerAlertActive(promise: Promise) {
    promise.resolve(WorkoutTimerAlertService.isAlertActive)
  }

  @ReactMethod
  fun scheduleTimerAlert(delayMs: Double, mode: String, uri: String?, volume: Double, kind: String, theme: String, accent: String) {
    val deadline = SystemClock.elapsedRealtime() + delayMs.toLong()
    reactContext.runOnUiQueueThread {
      val remaining = (deadline - SystemClock.elapsedRealtime()).coerceAtLeast(0L)
      WorkoutTimerScheduler.schedule(reactContext, remaining, mode, uri, volume, kind, theme, accent)
    }
  }

  @ReactMethod
  fun cancelScheduledTimerAlert() {
    reactContext.runOnUiQueueThread { WorkoutTimerScheduler.cancel(reactContext) }
  }

  @ReactMethod
  fun testTimer(mode: String, uri: String?, volume: Double, theme: String, accent: String, promise: Promise) {
    reactContext.runOnUiQueueThread {
      if (WorkoutTimerScheduler.busy(reactContext)) {
        promise.resolve(false)
      } else {
        WorkoutTimerScheduler.schedule(reactContext, 15000L, mode, uri, volume, "test", theme, accent)
        promise.resolve(true)
      }
    }
  }

  @ReactMethod
  fun requestFullScreenAlertPermission(promise: Promise) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
      promise.resolve(true)
      return
    }

    val notificationManager = reactContext.getSystemService(NotificationManager::class.java)
    if (notificationManager?.canUseFullScreenIntent() == true) {
      promise.resolve(true)
      return
    }

    val intent = Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT).apply {
      data = Uri.parse("package:${reactContext.packageName}")
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    }
    runCatching { reactContext.startActivity(intent) }
      .onSuccess { promise.resolve(false) }
      .onFailure { error -> promise.reject("timer_alert.full_screen_settings", error) }
  }

  @ReactMethod
  fun pickNotificationSound(promise: Promise) {
    val activity = currentActivity
    if (activity == null) {
      promise.reject("timer_sound.no_activity", "Activity is not available")
      return
    }

    pendingPromise = promise
    val intent = Intent(RingtoneManager.ACTION_RINGTONE_PICKER).apply {
      putExtra(RingtoneManager.EXTRA_RINGTONE_TYPE, RingtoneManager.TYPE_ALARM)
      putExtra(RingtoneManager.EXTRA_RINGTONE_TITLE, "Звук таймера")
      putExtra(RingtoneManager.EXTRA_RINGTONE_SHOW_SILENT, false)
      putExtra(RingtoneManager.EXTRA_RINGTONE_SHOW_DEFAULT, true)
      putExtra(RingtoneManager.EXTRA_RINGTONE_EXISTING_URI, RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM))
    }
    activity.startActivityForResult(intent, ringtonePickerRequestCode)
  }

  private fun soundResult(uri: String?, title: String?): WritableNativeMap =
    WritableNativeMap().apply {
      putString("uri", uri)
      putString("title", title)
    }

  companion object {
    private const val TIMER_ALERT_STOPPED_EVENT = "timerAlertStopped"
    private const val ringtonePickerRequestCode = 7401
  }
}
