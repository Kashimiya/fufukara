package io.github.kashimiya.fufukara;

import static io.github.kashimiya.fufukara.PackFiles.*;

import android.content.Context;
import android.graphics.BitmapFactory;
import android.media.MediaMetadataRetriever;
import android.net.Uri;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.*;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;
import org.json.*;

/**
 * Immutable content directories. The WebView commits its old-to-new reference in one IndexedDB
 * transaction.
 */
final class Archive {
  final Context ctx;
  final File pool;

  Archive(Context context) {
    this(context, new File(context.getFilesDir(), "packs"));
  }

  Archive(Context context, File root) {
    ctx = context;
    pool = root;
  }

  File directory(String key) throws IOException {
    if (!key.matches(ID)) throw new IOException("无效的媒体 ID");
    return new File(pool, key);
  }

  File asset(String key, String name) throws IOException {
    bound(name);
    return new File(directory(key), name);
  }

  private void inspect(File f, String role, JSONObject spec) throws Exception {
    if ("cover".equals(role)) {
      BitmapFactory.Options options = new BitmapFactory.Options();
      options.inJustDecodeBounds = true;
      BitmapFactory.decodeFile(f.getPath(), options);
      if (options.outWidth <= 0
          || options.outHeight <= 0
          || (long) options.outWidth * options.outHeight > 16_000_000)
        throw new IOException("无法读取封面，或封面尺寸过大");
    }
    if (role.equals("original") || role.equals("instrumental")) {
      MediaMetadataRetriever media = new MediaMetadataRetriever();
      try {
        media.setDataSource(f.getPath());
        String len = media.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION);
        if (len == null || Math.abs(Long.parseLong(len) - spec.getLong("duration")) > 1200)
          throw new IOException("音轨时长不匹配");
      } finally {
        media.release();
      }
    }
  }

  String importUri(Uri uri) throws Exception {
    if (!"content".equals(uri.getScheme())) throw new IOException("请从系统文件选择器导入");
    create(pool);
    File zip = File.createTempFile("fufu-", ".incoming", ctx.getCacheDir());
    File stage = new File(pool, "pending-" + UUID.randomUUID());
    try {
      try (InputStream in = ctx.getContentResolver().openInputStream(uri);
          FileOutputStream out = new FileOutputStream(zip)) {
        if (in == null) throw new IOException("无法打开选中的文件");
        copy(in, out, MAX, null);
      }
      return unpack(zip, stage);
    } finally {
      if (!zip.delete()) zip.deleteOnExit();
      if (stage.exists()) remove(stage);
    }
  }

  String unpack(File zip, File stage) throws Exception {
    try (ZipFile z = new ZipFile(zip)) {
      ZipEntry me = z.getEntry("manifest.json");
      if (me == null) throw new IOException("找不到歌曲包清单");
      byte[] raw = read(z.getInputStream(me), bound("manifest.json"));
      JSONObject m = new JSONObject(new String(raw, StandardCharsets.UTF_8));
      if (!"ktvpkg".equals(m.getString("format"))) throw new IOException("请选择 .ktvpkg 歌曲包");
      if (m.getInt("version") == 1) throw new IOException("请让 fufukara Skill 把这个旧包升级到 v2");
      if (m.getInt("version") != 2) throw new IOException("未支持的歌曲包版本");
      String key = hex(MessageDigest.getInstance("SHA-256").digest(raw));
      File dest = directory(key);
      Set<String> names = list(z);
      names.remove("manifest.json");
      JSONObject files = m.getJSONObject("files");
      if (!files.has("lyrics") || files.length() != names.size()) throw new IOException("附件和清单不一致");
      create(stage);
      try (FileOutputStream out = new FileOutputStream(new File(stage, "manifest.json"))) {
        out.write(raw);
      }
      for (Iterator<String> it = files.keys(); it.hasNext(); ) {
        String role = it.next();
        JSONObject spec = files.getJSONObject(role);
        String name = spec.getString("name");
        if (!names.remove(name)) throw new IOException("附件重复或缺少文件");
        boolean matches =
            switch (role) {
              case "original", "instrumental" -> name.startsWith("audio/" + role + ".");
              case "cover" -> name.startsWith("cover.");
              case "lyrics", "stage" -> name.equals(role + ".json");
              default -> false;
            };
        if (!matches) throw new IOException("媒体角色和文件不匹配");
        int max = bound(name);
        File target = new File(stage, name);
        create(target.getParentFile());
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        try (InputStream is = z.getInputStream(z.getEntry(name));
            FileOutputStream out = new FileOutputStream(target)) {
          if (copy(is, out, max, md) != spec.getLong("size")
              || !hex(md.digest()).equals(spec.getString("sha256")))
            throw new IOException("附件校验失败 · " + name);
        }
        inspect(target, role, spec);
      }
      if (!names.isEmpty()) throw new IOException("存在多余附件");
      if (dest.isDirectory()) return key;
      if (!stage.renameTo(dest)) throw new IOException("设备无法保存歌曲");
      return key;
    }
  }

  void collect(JSONArray active) throws Exception {
    Set<String> ids = new HashSet<>();
    for (int i = 0; i < active.length(); i++) {
      String k = active.getString(i);
      if (!k.matches(ID)) throw new IOException("不完整的曲库");
      ids.add(k);
    }
    File[] dirs = pool.listFiles();
    if (dirs == null) return;
    long cutoff = System.currentTimeMillis() - 86400000L;
    for (File f : dirs) {
      String n = f.getName();
      // A just-extracted folder may still be waiting for confirmation.
      if (f.lastModified() < cutoff
          && (n.startsWith("pending-") || n.matches(ID) && !ids.contains(n))) remove(f);
    }
  }
}
