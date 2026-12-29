package io.github.kashimiya.fufukara;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.*;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;

/** Host-side limits are enforced before JSON, images or audio reach a decoder. */
final class PackFiles {
  static final int MB = 1024 * 1024, MAX = 300 * MB;
  static final String ID = "[0-9a-f]{64}";

  static int bound(String name) throws IOException {
    if (name.equals("manifest.json")) return 64 * 1024;
    if (name.equals("lyrics.json")) return 5 * MB;
    if (name.equals("stage.json")) return 256 * 1024;
    if (name.matches("cover\\.(jpg|png|webp)")) return 6 * MB;
    if (name.matches("audio/(original|instrumental)\\.(mp3|m4a|ogg|flac|wav)")) return 144 * MB;
    throw new IOException("包内含有不支持的路径");
  }

  static String hex(byte[] data) {
    StringBuilder sb = new StringBuilder(data.length * 2);
    for (byte b : data)
      sb.append(Character.forDigit((b >> 4) & 15, 16)).append(Character.forDigit(b & 15, 16));
    return sb.toString();
  }

  static int copy(InputStream in, OutputStream out, int limit, MessageDigest md)
      throws IOException {
    byte[] buf = new byte[65536];
    int total = 0;
    for (int n; (n = in.read(buf)) != -1; ) {
      if (n > limit - total) throw new IOException("文件超过大小限制");
      if (md != null) md.update(buf, 0, n);
      out.write(buf, 0, n);
      total += n;
    }
    if (total == 0) throw new IOException("文件为空");
    return total;
  }

  static byte[] read(InputStream input, int limit) throws IOException {
    try (input;
        ByteArrayOutputStream output = new ByteArrayOutputStream()) {
      copy(input, output, limit, null);
      return output.toByteArray();
    }
  }

  static String readUtf(InputStream in, int max) throws IOException {
    return new String(read(in, max), StandardCharsets.UTF_8);
  }

  static void remove(File root) throws IOException {
    File[] children = root.listFiles();
    if (children != null) for (File child : children) remove(child);
    if (root.exists() && !root.delete()) throw new IOException("无法移除旧文件");
  }

  static void create(File root) throws IOException {
    if (!root.isDirectory() && !root.mkdirs()) throw new IOException("设备没有可用存储空间");
  }

  static Set<String> list(ZipFile z) throws IOException {
    Set<String> names = new HashSet<>();
    long total = 0;
    for (Enumeration<? extends ZipEntry> it = z.entries(); it.hasMoreElements(); ) {
      ZipEntry e = it.nextElement();
      String name = e.getName();
      if (!names.add(name) || names.size() > 6 || e.getSize() < 1 || e.getSize() > bound(name))
        throw new IOException("包内文件异常、过大或重复");
      total += e.getSize();
      if (total > MAX) throw new IOException("解包超过 300 MiB");
    }
    if (!names.contains("lyrics.json")) throw new IOException("缺少歌词文件");
    return names;
  }
}
