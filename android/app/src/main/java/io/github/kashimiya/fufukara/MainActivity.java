package io.github.kashimiya.fufukara;

import android.app.Activity;
import android.content.*;
import android.content.pm.ActivityInfo;
import android.graphics.Color;
import android.media.AudioManager;
import android.net.Uri;
import android.os.*;
import android.view.*;
import android.webkit.*;
import android.widget.FrameLayout;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.*;
import org.json.*;

public final class MainActivity extends Activity {
  static final String ORIGIN = "https://fufukara.invalid";
  static final int PICK = 178, SEND = 179, RESTORE = 180;
  static final String DEMO = "demo-(bay|pulse)";
  final ExecutorService disk = Executors.newSingleThreadExecutor();
  final Handler ui = new Handler(Looper.getMainLooper());
  WebView web;
  Archive archive;
  Transport transport;
  boolean mounted, onStage;
  private String lastCutout;
  String picker, exportText;
  Intent incoming;
  FrameLayout root;
  final BroadcastReceiver unplugged =
      new BroadcastReceiver() {
        @Override
        public void onReceive(Context c, Intent i) {
          if (AudioManager.ACTION_AUDIO_BECOMING_NOISY.equals(i.getAction())) transport.interrupt();
        }
      };

  @Override
  protected void onCreate(Bundle s) {
    super.onCreate(s);
    archive = new Archive(getApplicationContext());
    transport = new Transport(this, archive);
    root = new FrameLayout(this);
    root.setBackgroundColor(Color.rgb(9, 11, 24));
    web = new WebView(this);
    web.setBackgroundColor(Color.rgb(9, 11, 24));
    if (Build.VERSION.SDK_INT >= 30) {
      Window window = getWindow();
      WindowManager.LayoutParams attributes = window.getAttributes();
      attributes.layoutInDisplayCutoutMode =
          WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS;
      window.setAttributes(attributes);
      window.setDecorFitsSystemWindows(false);
      root.setOnApplyWindowInsetsListener(
          (v, ins) -> {
            // Extend the scene beneath the camera while keeping controls within the safe area.
            int types = WindowInsets.Type.ime();
            if (!onStage) types |= WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout();
            android.graphics.Insets pad = ins.getInsets(types);
            v.setPadding(pad.left, pad.top, pad.right, pad.bottom);
            android.graphics.Insets camera =
                onStage
                    ? ins.getInsets(WindowInsets.Type.displayCutout())
                    : android.graphics.Insets.NONE;
            String cuts = camera.left + "," + camera.top + "," + camera.right + "," + camera.bottom;
            if (mounted && !cuts.equals(lastCutout)) {
              lastCutout = cuts;
              send("cutout", true, cuts);
            }
            return WindowInsets.CONSUMED;
          });
    }
    root.addView(web, new FrameLayout.LayoutParams(-1, -1));
    setContentView(root);
    if (Build.VERSION.SDK_INT >= 33)
      getOnBackInvokedDispatcher().registerOnBackInvokedCallback(0, this::handleBack);
    if (BuildConfig.DEBUG) WebView.setWebContentsDebuggingEnabled(true);
    WebSettings cfg = web.getSettings();
    configureBundledScripts(cfg);
    cfg.setDomStorageEnabled(true);
    cfg.setAllowFileAccess(false);
    cfg.setAllowContentAccess(false);
    cfg.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
    cfg.setSupportMultipleWindows(false);
    cfg.setCacheMode(WebSettings.LOAD_NO_CACHE);
    web.setOverScrollMode(View.OVER_SCROLL_NEVER);
    web.setWebViewClient(
        new WebViewClient() {
          @Override
          public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail reason) {
            if (view != web) return true;
            mounted = false;
            transport.release();
            stage(false, false);
            root.removeView(view);
            web = null;
            view.destroy();
            android.widget.LinearLayout box = new android.widget.LinearLayout(MainActivity.this);
            box.setOrientation(android.widget.LinearLayout.VERTICAL);
            box.setGravity(Gravity.CENTER);
            box.setPadding(54, 30, 54, 30);
            android.widget.TextView label = new android.widget.TextView(MainActivity.this);
            label.setTextColor(Color.WHITE);
            label.setTextSize(17);
            label.setGravity(Gravity.CENTER);
            label.setText(R.string.renderer_unavailable);
            android.widget.Button retry = new android.widget.Button(MainActivity.this);
            retry.setText(R.string.retry);
            retry.setOnClickListener(v -> recreate());
            box.addView(label);
            box.addView(retry);
            root.addView(box, new FrameLayout.LayoutParams(-1, -1));
            return true;
          }

          @Override
          public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
            return true;
          }

          @Override
          public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
            return resource(r.getUrl());
          }
        });
    web.addJavascriptInterface(new Port(), "Fufu");
    web.loadUrl(ORIGIN + "/index.html");
    incoming = getIntent();
    IntentFilter filter = new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY);
    if (Build.VERSION.SDK_INT >= 33)
      registerReceiver(unplugged, filter, Context.RECEIVER_NOT_EXPORTED);
    else registerReceiver(unplugged, filter);
  }

  // The JS bridge is available only to the APK's packaged page. All network requests and
  // navigations are intercepted, file/content access is off, and the app has no INTERNET
  // permission.
  @android.annotation.SuppressLint("SetJavaScriptEnabled")
  private static void configureBundledScripts(WebSettings settings) {
    settings.setJavaScriptEnabled(true);
  }

  private WebResourceResponse resource(Uri uri) {
    try {
      String path = uri.getPath();
      if (!"https".equals(uri.getScheme())
          || !"fufukara.invalid".equals(uri.getAuthority())
          || path == null
          || !path.matches("/[a-zA-Z0-9_./-]+")
          || path.contains("..")
          || path.contains("//")) throw new IOException();
      String relative = path.substring(1);
      String ext = relative.substring(relative.lastIndexOf('.') + 1);
      String mime =
          switch (ext) {
            case "html" -> "text/html";
            case "txt" -> "text/plain";
            case "js" -> "text/javascript";
            case "css" -> "text/css";
            case "json" -> "application/json";
            case "png" -> "image/png";
            case "jpg" -> "image/jpeg";
            case "svg" -> "image/svg+xml";
            case "webp" -> "image/webp";
            case "woff2" -> "font/woff2";
            default -> throw new IOException();
          };
      InputStream input;
      if (relative.startsWith("pool/")) {
        String[] parts = relative.split("/", 3);
        if (parts.length != 3) throw new IOException();
        input = new FileInputStream(archive.asset(parts[1], parts[2]));
      } else input = getAssets().open(relative);
      Map<String, String> headers = new HashMap<>();
      headers.put(
          "Cache-Control", relative.startsWith("pool/") ? "private, max-age=86400" : "no-store");
      headers.put("X-Content-Type-Options", "nosniff");
      return new WebResourceResponse(
          mime,
          mime.startsWith("text/") || ext.equals("json") ? "UTF-8" : null,
          200,
          "OK",
          headers,
          input);
    } catch (Exception ignored) {
      return new WebResourceResponse(
          "text/plain", "UTF-8", 404, "Not Found", null, new ByteArrayInputStream(new byte[0]));
    }
  }

  private void stage(boolean active, boolean awake) {
    onStage = active;
    if (active && awake) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    setRequestedOrientation(
        active
            ? ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
            : ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
    if (Build.VERSION.SDK_INT >= 30) {
      WindowInsetsController c = getWindow().getInsetsController();
      if (c != null) {
        c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        if (active) c.hide(WindowInsets.Type.systemBars());
        else c.show(WindowInsets.Type.systemBars());
      }
      root.requestApplyInsets();
    } else
      getWindow()
          .getDecorView()
          .setSystemUiVisibility(
              active
                  ? View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                      | View.SYSTEM_UI_FLAG_FULLSCREEN
                      | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                  : 0);
  }

  void send(String id, boolean ok, Object data) {
    ui.post(
        () -> {
          if (web == null || isFinishing()) return;
          String quoted = data == null ? "null" : JSONObject.quote(data.toString());
          web.evaluateJavascript(
              "window.fufuReply?.(" + JSONObject.quote(id) + "," + ok + "," + quoted + ")", null);
        });
  }

  final class Port {
    @JavascriptInterface
    public void invoke(String id, String action, String payload) {
      if (id == null
          || !id.matches("[0-9]{1,12}")
          || action == null
          || payload == null
          || payload.length() > 12 * 1024 * 1024) return;
      ui.post(
          () -> {
            if (web == null) return;
            try {
              JSONObject p = new JSONObject(payload);
              switch (action) {
                case "ready":
                  mounted = true;
                  lastCutout = null;
                  root.requestApplyInsets();
                  intents();
                  break;
                case "stage":
                  stage(p.optBoolean("active"), p.optBoolean("awake"));
                  break;
                case "pick":
                case "restore":
                case "export":
                  select(action, id, p);
                  return;
                case "play":
                  transport.open(p, (ok, msg) -> send(id, ok, msg));
                  return;
                case "time":
                  send(id, true, transport.position());
                  return;
                case "pause":
                  transport.pause();
                  send(id, true, transport.last);
                  return;
                case "close":
                  transport.release();
                  break;
                case "remove":
                case "collect":
                  disk.execute(
                      () -> {
                        try {
                          if (action.equals("remove"))
                            PackFiles.remove(archive.directory(p.getString("key")));
                          else archive.collect(p.getJSONArray("keys"));
                          send(id, true, null);
                        } catch (Exception e) {
                          send(id, false, "清理媒体失败");
                        }
                      });
                  return;
                case "minimize":
                  moveTaskToBack(true);
                  break;
                default:
                  send(id, false, "不支持此操作");
                  return;
              }
              send(id, true, null);
            } catch (Exception e) {
              send(id, false, "设备无法完成此操作");
            }
          });
    }
  }

  void select(String action, String id, JSONObject payload) throws Exception {
    if (picker != null) {
      send(id, false, "文件选择器已打开");
      return;
    }
    int which = "export".equals(action) ? SEND : ("restore".equals(action) ? RESTORE : PICK);
    Intent i =
        new Intent(which == SEND ? Intent.ACTION_CREATE_DOCUMENT : Intent.ACTION_OPEN_DOCUMENT);
    i.addCategory(Intent.CATEGORY_OPENABLE);
    i.setType(which == SEND ? "application/json" : "*/*");
    if (which == PICK) i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
    if (which == SEND) {
      exportText = payload.getString("text");
      i.putExtra(Intent.EXTRA_TITLE, "fufukara-" + System.currentTimeMillis() + ".fufupatch");
    }
    picker = id;
    try {
      startActivityForResult(i, which);
    } catch (Exception e) {
      picker = null;
      exportText = null;
      throw e;
    }
  }

  @Override
  protected void onActivityResult(int code, int result, Intent data) {
    super.onActivityResult(code, result, data);
    if (code != SEND && code != PICK && code != RESTORE) return;
    String id = picker, body = exportText;
    picker = null;
    exportText = null;
    if (id == null) return;
    if (result != RESULT_OK || data == null) {
      send(id, true, null);
      return;
    }
    if (code == PICK) {
      importItems(data, id);
      return;
    }
    Uri u = data.getData();
    if (u == null || !"content".equals(u.getScheme())) {
      send(id, false, "无效的目标文件");
      return;
    }
    disk.execute(
        () -> {
          try {
            if (code == SEND) {
              try (OutputStream out = getContentResolver().openOutputStream(u, "wt")) {
                if (out == null) throw new IOException();
                out.write(body.getBytes(StandardCharsets.UTF_8));
              }
              send(id, true, "ok");
            } else
              send(
                  id,
                  true,
                  PackFiles.readUtf(getContentResolver().openInputStream(u), 12 * PackFiles.MB));
          } catch (Exception e) {
            send(id, false, "修正文件读写失败");
          }
        });
  }

  @Override
  protected void onNewIntent(Intent i) {
    super.onNewIntent(i);
    setIntent(i);
    incoming = i;
    intents();
  }

  private void intents() {
    if (!mounted || incoming == null) return;
    Intent i = incoming;
    incoming = null;
    String a = i.getAction();
    if (Intent.ACTION_SEND.equals(a)
        || Intent.ACTION_SEND_MULTIPLE.equals(a)
        || Intent.ACTION_VIEW.equals(a)) {
      // A share can be initiated by another app. Do not treat such an intent as a file-picker
      // grant.
      setIntent(new Intent());
      new android.app.AlertDialog.Builder(this)
          .setTitle("导入分享的歌曲包？")
          .setMessage("检查附件后加入本机曲库。重名的不同录音分开保存。")
          .setNegativeButton("取消", null)
          .setPositiveButton("导入", (dialog, which) -> importItems(i, "incoming"))
          .show();
    }
  }

  private void importItems(Intent data, String id) {
    Set<Uri> uris = new LinkedHashSet<>();
    if (data.getData() != null) uris.add(data.getData());
    ClipData clips = data.getClipData();
    if (clips != null)
      for (int i = 0; i < clips.getItemCount() && uris.size() < 51; i++)
        uris.add(clips.getItemAt(i).getUri());
    try {
      if (Intent.ACTION_SEND.equals(data.getAction())) {
        Uri u = data.getParcelableExtra(Intent.EXTRA_STREAM);
        if (u != null) uris.add(u);
      } else if (Intent.ACTION_SEND_MULTIPLE.equals(data.getAction())) {
        ArrayList<Uri> more = data.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
        if (more != null)
          for (Uri uri : more) {
            uris.add(uri);
            if (uris.size() > 50) break;
          }
      }
    } catch (RuntimeException e) {
      send(id, false, "无法读取分享内容");
      return;
    }
    uris.remove(null);
    if (uris.size() > 50 || uris.isEmpty()) {
      send(id, false, "一次可导入 1 到 50 首歌");
      return;
    }
    disk.execute(
        () -> {
          JSONArray items = new JSONArray();
          int n = 0;
          for (Uri u : uris) {
            send("progress", true, ++n + " / " + uris.size());
            try {
              items.put(archive.importUri(u));
            } catch (Exception e) {
              items.put(
                  "!"
                      + (e instanceof IOException
                              && e.getMessage() != null
                              && !e.getMessage().contains("/")
                          ? e.getMessage()
                          : "无法读取歌曲包，请核对格式与权限"));
            }
          }
          send(id, true, items);
        });
  }

  private void handleBack() {
    if (mounted) send("back", true, null);
    else finish();
  }

  @Override
  public boolean dispatchKeyEvent(KeyEvent event) {
    // Android 13+ dispatches gestures to the callback registered in onCreate.
    // Earlier systems map the back gesture to KEYCODE_BACK.
    if (Build.VERSION.SDK_INT < 33 && event.getKeyCode() == KeyEvent.KEYCODE_BACK) {
      if (event.getAction() == KeyEvent.ACTION_UP && !event.isCanceled()) handleBack();
      return true;
    }
    return super.dispatchKeyEvent(event);
  }

  @Override
  protected void onPause() {
    if (transport != null) transport.interrupt();
    if (mounted) send("background", true, null);
    super.onPause();
  }

  @Override
  protected void onDestroy() {
    unregisterReceiver(unplugged);
    transport.release();
    disk.shutdown();
    if (web != null) {
      web.removeJavascriptInterface("Fufu");
      root.removeAllViews();
      web.destroy();
      web = null;
    }
    super.onDestroy();
  }
}
