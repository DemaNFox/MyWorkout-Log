package com.workoutlogger.mvp

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Log
import androidx.core.app.NotificationCompat
import java.util.UUID

// All transitions run on the Android main looper. A delayed broadcast must never
// finish a replacement timer or revive an alert the user already stopped.
object WorkoutTimerScheduler {
  private const val CHANNEL = "workout_countdown_v1"
  private const val COUNTDOWN = 5104
  private const val ALARM = 7403
  private const val ID = "timerId"
  private const val TAG = "WorkoutTimer"
  private val handler = Handler(Looper.getMainLooper())
  private fun prefs(c: Context) = c.getSharedPreferences("workout_timer", Context.MODE_PRIVATE)
  private fun alarms(c: Context) = c.getSystemService(AlarmManager::class.java)!!
  private fun notifications(c: Context) = c.getSystemService(NotificationManager::class.java)!!
  private fun intent(c: Context) = Intent(c, WorkoutTimerAlertReceiver::class.java)
    .setAction(WorkoutTimerAlertReceiver.ACTION_TIMER_ALERT)

  fun current(c: Context): String? = prefs(c).getString(ID, null)

  private fun clearCountdown(c: Context) {
    handler.removeCallbacksAndMessages(null)
    PendingIntent.getBroadcast(c, ALARM, intent(c), PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE)?.let {
      alarms(c).cancel(it)
      it.cancel()
    }
    notifications(c).cancel(COUNTDOWN)
  }

  fun busy(c: Context): Boolean {
    if (WorkoutTimerAlertService.isAlertActive) return true
    if (current(c) == null) return false
    val deadline = prefs(c).getLong("deadline", 0)
    return deadline + 10000L > System.currentTimeMillis() &&
      PendingIntent.getBroadcast(c, ALARM, intent(c), PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE) != null
  }

  fun cancel(c: Context) {
    clearCountdown(c)
    WorkoutTimerAlertService.stop(c)
  }

  fun schedule(c: Context, delay: Long, mode: String, uri: String?, volume: Double, kind: String, theme: String, accent: String) {
    cancel(c)
    val token = UUID.randomUUID().toString()
    val trigger = System.currentTimeMillis() + delay
    val elapsed = SystemClock.elapsedRealtime() + delay
    val alert = intent(c).putExtra(ID, token).putExtra("kind", kind)
      .putExtra("theme", theme).putExtra("accent", accent)
      .putExtra(WorkoutTimerAlertReceiver.EXTRA_MODE, mode)
      .putExtra(WorkoutTimerAlertReceiver.EXTRA_SOUND_URI, uri)
      .putExtra(WorkoutTimerAlertReceiver.EXTRA_VOLUME, volume)
    prefs(c).edit().putString(ID, token).putLong("deadline", trigger).apply()
    val operation = PendingIntent.getBroadcast(c, ALARM, alert,
      PendingIntent.FLAG_CANCEL_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    val open = PendingIntent.getActivity(c, 5105, Intent(c, MainActivity::class.java)
      .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), PendingIntent.FLAG_IMMUTABLE)
    val manager = alarms(c)
    val exact = runCatching {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !manager.canScheduleExactAlarms()) false
      else {
        manager.setAlarmClock(AlarmManager.AlarmClockInfo(trigger, open), operation)
        true
      }
    }.getOrDefault(false)
    if (!exact) {
      Log.w(TAG, "Exact alarms unavailable, using idle-compatible alarm")
      manager.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, elapsed, operation)
    }
    if (delay > 0) runCatching { countdown(c, kind, trigger, delay, open) }
      .onFailure { Log.w(TAG, "Countdown notification unavailable", it) }
    // While awake this backs up late alarm delivery. Leave the exact wakeup
    // intact until the foreground service has actually accepted the alert.
    handler.postDelayed({ fire(c, alert, true) }, (elapsed - SystemClock.elapsedRealtime()).coerceAtLeast(0))
  }

  private fun countdown(c: Context, kind: String, trigger: Long, delay: Long, open: PendingIntent) {
    val manager = notifications(c)
    if (Build.VERSION.SDK_INT >= 26) {
      manager.createNotificationChannel(NotificationChannel(CHANNEL, "Обратный отсчёт", NotificationManager.IMPORTANCE_DEFAULT).apply {
        setSound(null, null)
        enableVibration(false)
        lockscreenVisibility = Notification.VISIBILITY_PUBLIC
      })
    }
    val title = when (kind) {
      "exercise" -> "Упражнение"
      "test" -> "Проверка таймера"
      else -> "Отдых между подходами"
    }
    val finish = java.text.SimpleDateFormat("HH:mm:ss", java.util.Locale.getDefault()).format(java.util.Date(trigger))
    manager.notify(COUNTDOWN, NotificationCompat.Builder(c, CHANNEL)
      .setSmallIcon(R.drawable.ic_workout_timer)
      .setContentTitle(title).setContentText("До $finish")
      .setWhen(trigger).setShowWhen(true).setUsesChronometer(true).setChronometerCountDown(true)
      .setCategory("stopwatch").setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setOnlyAlertOnce(true).setSilent(true).setOngoing(true).setTimeoutAfter(delay)
      .setContentIntent(open).build())
  }

  fun fire(c: Context, alert: Intent, local: Boolean = false) {
    val token = alert.getStringExtra(ID) ?: return
    if (current(c) != token || WorkoutTimerAlertService.isAlertActive) return
    if (alert.getStringExtra("mode") == "silent") {
      cancel(c)
      return
    }
    runCatching { WorkoutTimerAlertService.start(c, alert) }.onFailure {
      Log.w(TAG, "Alert service start refused", it)
      if (!local) {
        clearCountdown(c)
        WorkoutTimerAlertService.postFallback(c, alert)
      }
    }
  }

  fun accepted(c: Context) = clearCountdown(c)
  fun finished(c: Context) { prefs(c).edit().clear().apply() }
}
