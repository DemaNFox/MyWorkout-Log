package com.workoutlogger.mvp

import android.app.Activity
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.os.Build
import android.os.Bundle
import android.view.Gravity
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.WindowManager
import android.widget.Button
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.core.content.ContextCompat
import kotlin.math.roundToInt

class WorkoutTimerAlertActivity : Activity() {
  private val stoppedReceiver = object : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
      // A delayed broadcast may belong to the previous alert in this task.
      if (!isCurrent(this@WorkoutTimerAlertActivity.intent)) finish()
    }
  }

  private fun isCurrent(alert: Intent): Boolean {
    val timerId = alert.getStringExtra("timerId") ?: return false
    return timerId.isNotBlank() && WorkoutTimerAlertService.isCurrent(this, timerId)
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    ContextCompat.registerReceiver(
      this, stoppedReceiver, IntentFilter(WorkoutTimerAlertService.ACTION_ALERT_STOPPED),
      ContextCompat.RECEIVER_NOT_EXPORTED,
    )
    if (!isCurrent(intent)) {
      finish()
      return
    }

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
      setShowWhenLocked(true)
      setTurnScreenOn(true)
    } else {
      @Suppress("DEPRECATION")
      window.addFlags(
        WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
          WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON,
      )
    }
    window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    setFinishOnTouchOutside(false)
    showAlert(intent)
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    if (isCurrent(intent)) {
      setIntent(intent)
      showAlert(intent)
    } else if (!isCurrent(this.intent)) {
      finish()
    }
  }

  override fun onResume() {
    super.onResume()
    if (!isCurrent(intent)) finish()
  }

  override fun onDestroy() {
    unregisterReceiver(stoppedReceiver)
    super.onDestroy()
  }

  @Deprecated("The timer alert must be stopped explicitly while it is ringing.")
  override fun onBackPressed() = Unit

  private fun dp(value: Int) = (value * resources.displayMetrics.density).roundToInt()

  private fun rounded(color: Int, radius: Int) = GradientDrawable().apply {
    setColor(color)
    cornerRadius = dp(radius).toFloat()
  }

  private fun showAlert(alert: Intent) {
    val timerId = requireNotNull(alert.getStringExtra("timerId"))
    val dark = alert.getStringExtra("theme") == "dark"
    val (lightAccent, darkAccent, darkSurface) = when (alert.getStringExtra("accent")) {
      "blue" -> Triple("#215da8", "#83baff", "#1a2a3a")
      "violet" -> Triple("#7146a3", "#cca7f2", "#2b2335")
      "amber" -> Triple("#946012", "#f4c774", "#30281c")
      else -> Triple("#176c58", "#6dd8af", "#1b2825")
    }
    val primary = Color.parseColor(if (dark) darkAccent else lightAccent)
    val surface = if (dark) Color.parseColor(darkSurface) else Color.WHITE
    val headline = when (alert.getStringExtra("kind")) {
      "rest" -> "Отдых завершён"
      "exercise" -> "Время упражнения истекло"
      "test" -> "Проверка таймера"
      else -> "Время вышло"
    }
    title = headline
    val panel = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER_HORIZONTAL
      setPadding(dp(22), dp(28), dp(22), dp(22))
    }
    panel.addView(ImageView(this).apply {
      setImageResource(android.R.drawable.ic_lock_idle_alarm)
      setColorFilter(primary)
      background = rounded((primary and 0x00ffffff) or 0x22000000, 34)
      setPadding(dp(15), dp(15), dp(15), dp(15))
    }, dp(68), dp(68))
    panel.addView(TextView(this).apply {
      text = "WORKOUT LOGGER"
      letterSpacing = 0.12f
      textSize = 12f
      setTypeface(null, Typeface.BOLD)
      setTextColor(primary)
      setPadding(0, dp(16), 0, dp(6))
    })
    panel.addView(TextView(this).apply {
      text = headline
      textSize = 24f
      setTypeface(null, Typeface.BOLD)
      setTextColor(Color.parseColor(if (dark) "#f1f6f2" else "#162520"))
      gravity = Gravity.CENTER
      setPadding(0, 0, 0, dp(22))
    }, MATCH_PARENT, WRAP_CONTENT)
    panel.addView(Button(this).apply {
      text = "Остановить сигнал"
      isAllCaps = false
      textSize = 18f
      setTypeface(null, Typeface.BOLD)
      setTextColor(surface)
      minHeight = dp(56)
      backgroundTintList = null
      background = RippleDrawable(ColorStateList.valueOf(0x33000000), rounded(primary, 16), null)
      setPadding(dp(12), dp(12), dp(12), dp(12))
      setOnClickListener {
        if (this@WorkoutTimerAlertActivity.intent.getStringExtra("timerId") == timerId) {
          WorkoutTimerAlertService.stop(this@WorkoutTimerAlertActivity, timerId)
          finish()
        }
      }
    }, MATCH_PARENT, WRAP_CONTENT)

    setContentView(ScrollView(this).apply {
      background = rounded(surface, 26)
      addView(panel, MATCH_PARENT, WRAP_CONTENT)
    })
    window.setLayout(dp((resources.configuration.screenWidthDp - 32).coerceIn(1, 380)), WRAP_CONTENT)
  }
}
