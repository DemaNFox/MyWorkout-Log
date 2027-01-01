package com.workoutlogger.mvp

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class WorkoutTimerAlertReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    when (intent.action) {
      ACTION_TIMER_ALERT -> WorkoutTimerScheduler.fire(context, intent)
      ACTION_STOP_TIMER_ALERT -> intent.getStringExtra("timerId")?.let { WorkoutTimerAlertService.stop(context, it) }
    }
  }

  companion object {
    const val ACTION_TIMER_ALERT = "com.workoutlogger.mvp.TIMER_ALERT"
    const val ACTION_STOP_TIMER_ALERT = "com.workoutlogger.mvp.STOP_TIMER_ALERT"
    const val EXTRA_MODE = "mode"
    const val EXTRA_SOUND_URI = "soundUri"
    const val EXTRA_VOLUME = "volume"
  }
}
