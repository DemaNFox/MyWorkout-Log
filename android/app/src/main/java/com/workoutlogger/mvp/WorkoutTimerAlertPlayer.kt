package com.workoutlogger.mvp

import android.content.Context
import android.media.*
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.util.Log

class WorkoutTimerAlertPlayer {
  private val handler = Handler(Looper.getMainLooper())
  private var active: MediaPlayer? = null
  private var tone: ToneGenerator? = null

  fun play(c: Context, uri: String?, volume: Float) {
    stop()
    val sources = listOfNotNull(
      uri?.takeIf { it.isNotBlank() }?.let(Uri::parse),
      RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
    ).distinct().iterator()

    fun attempt() {
      if (!sources.hasNext()) {
        runCatching {
          val generator = ToneGenerator(AudioManager.STREAM_ALARM, (volume * 100).toInt().coerceIn(1,100))
          tone = generator
          val pulse = object : Runnable {
            override fun run() {
              if (tone !== generator) return
              generator.startTone(ToneGenerator.TONE_PROP_BEEP2, 500)
              handler.postDelayed(this, 1100)
            }
          }
          pulse.run()
          Log.i("WorkoutTimer", "Backup tone started")
        }.onFailure { Log.e("WorkoutTimer", "Cannot start backup tone", it) }
        return
      }
      val source = sources.next()
      val player = runCatching { MediaPlayer() }.getOrElse { attempt(); return }
      active = player
      fun failed(reason: String) {
        if (active !== player) return
        Log.w("WorkoutTimer", "Alarm playback failed ($reason), trying fallback")
        active = null
        handler.removeCallbacksAndMessages(null)
        player.release()
        attempt()
      }
      runCatching {
        player.setAudioAttributes(AudioAttributes.Builder()
          .setUsage(AudioAttributes.USAGE_ALARM)
          .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build())
        player.setWakeMode(c, PowerManager.PARTIAL_WAKE_LOCK)
        player.setOnErrorListener { _, what, extra -> failed("$what/$extra"); true }
        player.setOnPreparedListener {
          if (active === player) {
            handler.removeCallbacksAndMessages(null)
            runCatching {
              it.start()
              Log.i("WorkoutTimer", "Alarm playback started")
            }.onFailure { failed("start") }
          }
        }
        player.setDataSource(c, source)
        player.isLooping = true
        player.setVolume(volume, volume)
        handler.postDelayed({ failed("prepare timeout") }, 3000)
        player.prepareAsync()
      }.onFailure { failed(it.javaClass.simpleName) }
    }
    attempt()
  }

  fun stop() {
    handler.removeCallbacksAndMessages(null)
    val old = active
    active = null
    old?.release()
    tone?.release()
    tone = null
  }
}
