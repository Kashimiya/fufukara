package io.github.kashimiya.fufukara;

import android.content.Context;
import android.content.res.AssetFileDescriptor;
import android.media.*;
import java.io.IOException;
import org.json.JSONObject;

/** A single player owns audio focus. Audio position is sampled from the media clock. */
final class Transport {
  interface Completion {
    void finish(boolean ok, String value);
  }

  final MainActivity activity;
  final Archive archive;
  final AudioManager manager;
  final AudioAttributes attributes =
      new AudioAttributes.Builder()
          .setUsage(AudioAttributes.USAGE_MEDIA)
          .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
          .build();
  final AudioFocusRequest focus;
  MediaPlayer player;
  Completion pending;
  boolean ready;
  boolean audible;
  String source = "";
  volatile int last;

  Transport(MainActivity a, Archive archive) {
    this.activity = a;
    this.archive = archive;
    manager = (AudioManager) a.getSystemService(Context.AUDIO_SERVICE);
    focus =
        new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
            .setAudioAttributes(attributes)
            .setOnAudioFocusChangeListener(
                change -> {
                  if (change < 0) interrupt();
                })
            .build();
  }

  void interrupt() {
    if (audible || pending != null) {
      if (!ready) release();
      else {
        cancel();
        pause();
      }
      activity.send("interrupted", true, null);
    }
  }

  void cancel() {
    if (pending != null) {
      Completion cb = pending;
      pending = null;
      cb.finish(false, "播放已切换");
    }
  }

  void complete(boolean ok, String message) {
    if (pending != null) {
      Completion cb = pending;
      pending = null;
      cb.finish(ok, message);
    }
  }

  void open(JSONObject obj, Completion callback) throws Exception {
    String key = obj.getString("key"), file = obj.getString("file");
    if (!file.matches("audio/(original|instrumental)\\.(mp3|m4a|ogg|flac|wav)"))
      throw new IOException("音轨路径无效");
    final int ms = Math.max(0, obj.optInt("ms", 0));
    final boolean play = obj.optBoolean("play");
    if (ready && source.equals(key + ":" + file)) {
      cancel();
      pending = callback;
      seek(ms, play);
      return;
    }
    release();
    pending = callback;
    source = key + ":" + file;
    MediaPlayer p = new MediaPlayer();
    player = p;
    p.setAudioAttributes(attributes);
    p.setOnErrorListener(
        (mp, what, extra) -> {
          if (player == mp) {
            complete(false, "当前音轨无法播放");
            release();
            activity.send("mediaError", true, null);
          }
          return true;
        });
    p.setOnCompletionListener(
        mp -> {
          if (player != mp || !ready) return;
          audible = false;
          last = mp.getDuration();
          manager.abandonAudioFocusRequest(focus);
          activity.send("ended", true, null);
        });
    p.setOnPreparedListener(
        mp -> {
          if (mp != player) return;
          ready = true;
          try {
            seek(ms, play);
          } catch (Exception e) {
            complete(false, "无法定位音轨");
            release();
          }
        });
    try {
      if (key.equals("demo-bay") || key.equals("demo-pulse")) {
        try (AssetFileDescriptor fd = activity.getAssets().openFd("demo/" + key + "/" + file)) {
          p.setDataSource(fd.getFileDescriptor(), fd.getStartOffset(), fd.getLength());
        }
      } else p.setDataSource(archive.asset(key, file).getPath());
      p.prepareAsync();
    } catch (Exception e) {
      complete(false, "找不到音频，请重新导入此包");
      release();
    }
  }

  void seek(int ms, boolean shouldPlay) {
    final MediaPlayer p = player;
    if (p.isPlaying()) p.pause();
    if (audible && !shouldPlay) manager.abandonAudioFocusRequest(focus);
    audible = false;
    final int target = Math.min(ms, Math.max(0, p.getDuration() - 1));
    final Completion request = pending;
    p.setOnSeekCompleteListener(
        mp -> {
          if (mp != player || pending != request || request == null) return;
          mp.setOnSeekCompleteListener(null);
          try {
            last = mp.getCurrentPosition();
            if (shouldPlay) start();
            complete(true, Integer.toString(last));
          } catch (Exception e) {
            complete(false, "无法获得音频焦点");
            pause();
          }
        });
    p.seekTo(target, MediaPlayer.SEEK_CLOSEST);
  }

  void start() throws IOException {
    if (!ready || manager.requestAudioFocus(focus) != AudioManager.AUDIOFOCUS_REQUEST_GRANTED)
      throw new IOException("无法获取音频焦点");
    player.start();
    audible = true;
  }

  void pause() {
    cancel();
    if (player != null && ready)
      try {
        if (player.isPlaying()) player.pause();
        last = player.getCurrentPosition();
      } catch (IllegalStateException ignored) {
      }
    if (audible) manager.abandonAudioFocusRequest(focus);
    audible = false;
  }

  int position() {
    if (ready && player != null)
      try {
        last = player.getCurrentPosition();
      } catch (IllegalStateException ignored) {
      }
    return last;
  }

  void release() {
    pause();
    if (player != null) {
      player.release();
      player = null;
    }
    last = 0;
    ready = false;
    source = "";
  }
}
