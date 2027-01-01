package com.workoutlogger.mvp

import android.app.*
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.net.Uri
import android.os.*
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat

class WorkoutTimerAlertService : Service() {
  private val player = WorkoutTimerAlertPlayer()
  private val handler = Handler(Looper.getMainLooper())
  private var vibrator: Vibrator? = null
  private var playing: String? = null

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val token = intent?.getStringExtra("timerId")
    if (intent == null || token == null || !isCurrent(this, token)) {
      if (!isAlertActive) stopSelf(startId)
      return START_NOT_STICKY
    }
    if (playing == token) return START_NOT_STICKY
    releaseAlert()
    playing = token
    runningIntent = intent
    isAlertActive = true
    startForeground(NOTIFICATION_ID, notification(this, intent, false))
    WorkoutTimerScheduler.accepted(this)
    val mode = intent.getStringExtra("mode")
    val volume = intent.getDoubleExtra("volume", 1.0).coerceIn(0.0, 1.0)
    if (mode == "vibrate" || mode == "sound-vibrate") {
      vibrator = getSystemService(Vibrator::class.java)
      val pattern = longArrayOf(0L, 350L, 180L, 350L, 180L, 650L)
      @Suppress("DEPRECATION")
      if (Build.VERSION.SDK_INT >= 26) vibrator?.vibrate(VibrationEffect.createWaveform(pattern, 0))
      else vibrator?.vibrate(pattern, 0)
    }
    if ((mode == "sound" || mode == "sound-vibrate") && volume > 0) {
      player.play(this, intent.getStringExtra("soundUri"), volume.toFloat())
    }
    if (intent.getStringExtra("kind") == "test") {
      handler.postDelayed({ stop(this, token) }, 8000L)
    }
    return START_NOT_STICKY
  }

  private fun releaseAlert() {
    handler.removeCallbacksAndMessages(null)
    player.stop()
    vibrator?.cancel()
    vibrator = null
  }

  override fun onDestroy() {
    releaseAlert()
    if (playing == WorkoutTimerScheduler.current(this) && playing != null) {
      runningIntent = null
      isAlertActive = false
      WorkoutTimerScheduler.finished(this)
      notifyStopped(this)
    }
    super.onDestroy()
  }

  companion object {
    const val ACTION_ALERT_STOPPED = "com.workoutlogger.mvp.TIMER_ALERT_STOPPED"
    private const val NOTIFICATION_ID = 5101
    @Volatile var isAlertActive = false
      private set

    private var runningIntent: Intent? = null

    fun showIfRinging(activity: Activity) {
      val alert = runningIntent ?: return
      if (isAlertActive) activity.startActivity(Intent(activity, WorkoutTimerAlertActivity::class.java)
        .putExtras(alert).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP))
    }

    fun isCurrent(c: Context, timerId: String) = WorkoutTimerScheduler.current(c) == timerId

    fun start(c: Context, alert: Intent) {
      ContextCompat.startForegroundService(c, Intent(c, WorkoutTimerAlertService::class.java).putExtras(alert))
    }

    fun stop(c: Context, timerId: String? = null) {
      if (timerId != null && !isCurrent(c, timerId)) return
      val active = isAlertActive
      runningIntent = null
      isAlertActive = false
      WorkoutTimerScheduler.finished(c)
      c.stopService(Intent(c, WorkoutTimerAlertService::class.java))
      c.getSystemService(NotificationManager::class.java)?.cancel(NOTIFICATION_ID)
      if (active || timerId != null) notifyStopped(c)
    }

    private fun notifyStopped(c: Context) {
      c.sendBroadcast(Intent(ACTION_ALERT_STOPPED).setPackage(c.packageName))
    }

    fun postFallback(c: Context, alert: Intent) {
      runCatching {
        c.getSystemService(NotificationManager::class.java)?.notify(NOTIFICATION_ID, notification(c, alert, true))
        if (alert.getStringExtra("kind") == "test") {
          val token = alert.getStringExtra("timerId")!!
          Handler(Looper.getMainLooper()).postDelayed({ stop(c, token) }, 8000)
        }
      }.onFailure {
        Log.e("WorkoutTimer", "Fallback notification unavailable", it)
        WorkoutTimerScheduler.finished(c)
      }
    }

    private fun notification(c: Context, alert: Intent, fallback: Boolean): Notification {
      val id = alert.getStringExtra("timerId")!!
      val mode = alert.getStringExtra("mode")
      val sound = fallback && (mode == "sound" || mode == "sound-vibrate") && alert.getDoubleExtra("volume", 1.0) > 0
      val buzz = fallback && (mode == "vibrate" || mode == "sound-vibrate")
      val channel = if (fallback) "workout_backup_${sound}_$buzz" else "workout_rest_timer_active_v4"
      val tone = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
      if (Build.VERSION.SDK_INT >= 26) {
        c.getSystemService(NotificationManager::class.java)?.createNotificationChannel(
          NotificationChannel(channel, if (fallback) "Резервный сигнал" else "Завершение таймера", NotificationManager.IMPORTANCE_HIGH).apply {
            lockscreenVisibility = Notification.VISIBILITY_PUBLIC
            setSound(if (sound) tone else null, AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build())
            enableVibration(buzz)
          })
      }
      val unique = Uri.parse("workout-timer://alarm/$id")
      val show = PendingIntent.getActivity(c, 5102, Intent(c, WorkoutTimerAlertActivity::class.java)
        .setData(unique).putExtras(alert).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP),
        PendingIntent.FLAG_IMMUTABLE)
      val stop = PendingIntent.getBroadcast(c, 5103, Intent(c, WorkoutTimerAlertReceiver::class.java)
        .setData(unique).putExtra("timerId",id).setAction(WorkoutTimerAlertReceiver.ACTION_STOP_TIMER_ALERT),
        PendingIntent.FLAG_IMMUTABLE)
      val title = when (alert.getStringExtra("kind")) {
        "exercise" -> "Время упражнения истекло"
        "test" -> "Проверка таймера"
        else -> "Отдых завершён"
      }
      return NotificationCompat.Builder(c, channel)
        .setSmallIcon(R.drawable.ic_workout_timer).setContentTitle(title)
        .setContentText("Нажмите, чтобы открыть таймер")
        .setCategory(NotificationCompat.CATEGORY_ALARM).setPriority(NotificationCompat.PRIORITY_MAX)
        .setVisibility(NotificationCompat.VISIBILITY_PUBLIC).setOngoing(true)
        .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
        .setContentIntent(show).setFullScreenIntent(show, true)
        .apply {
          if (fallback && alert.getStringExtra("kind") == "test") setTimeoutAfter(8000)
          if (sound) setSound(tone)
          if (buzz) setVibrate(longArrayOf(0,350,180,350))
        }
        .addAction(R.drawable.ic_workout_timer,"Остановить сигнал",stop).build()
    }
  }
}
