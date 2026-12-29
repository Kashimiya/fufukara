package io.github.kashimiya.fufukara;

import android.app.Activity;
import android.app.Instrumentation;
import android.os.Bundle;
import java.io.*;
import java.util.UUID;
import java.util.zip.*;

/**
 * Exercises Android's own image and media decoders plus the exact extraction path used by the app.
 */
public final class PackInstrumentation extends Instrumentation {
  @Override
  public void onCreate(Bundle args) {
    super.onCreate(args);
    start();
  }

  @Override
  public void onStart() {
    Bundle result = new Bundle();
    File scratch = new File(getTargetContext().getCacheDir(), "test-" + UUID.randomUUID());
    int code = Activity.RESULT_CANCELED;
    try {
      PackFiles.create(scratch);
      Archive archive = new Archive(getTargetContext(), new File(scratch, "pool"));
      PackFiles.create(archive.pool);
      for (String sample : new String[] {"bay", "pulse"}) {
        File zip = new File(scratch, sample + ".ktvpkg");
        try (InputStream in = getContext().getAssets().open(zip.getName());
            FileOutputStream out = new FileOutputStream(zip)) {
          PackFiles.copy(in, out, PackFiles.MAX, null);
        }
        String key = archive.unpack(zip, new File(scratch, "first-" + sample));
        String again = archive.unpack(zip, new File(scratch, "second-" + sample));
        if (!key.equals(again)
            || archive.asset(key, "audio/instrumental.mp3").length() < 1000
            || !archive.asset(key, "lyrics.json").isFile()
            || !archive.asset(key, "stage.json").isFile()
            || !archive.asset(key, "cover.webp").isFile())
          throw new AssertionError(sample + " did not round-trip");
        result.putString(sample, "ok");
      }
      File corrupt = new File(scratch, "corrupt.ktvpkg");
      try (ZipOutputStream out = new ZipOutputStream(new FileOutputStream(corrupt))) {
        for (String name : new String[] {"manifest.json", "lyrics.json"}) {
          out.putNextEntry(new ZipEntry(name));
          out.write(
              name.equals("lyrics.json")
                  ? new byte[] {1}
                  : "{\"format\":\"ktvpkg\",\"version\":2,\"files\":{\"lyrics\":{\"name\":\"lyrics.json\",\"size\":1,\"sha256\":\"incorrect\"}}}"
                      .getBytes("UTF-8"));
          out.closeEntry();
        }
      }
      try {
        archive.unpack(corrupt, new File(scratch, "broken"));
        throw new AssertionError("Invalid package accepted");
      } catch (IOException ok) {
        result.putString("invalid", "rejected");
      }
      File[] dirs = archive.pool.listFiles();
      if (dirs == null || dirs.length != 2)
        throw new AssertionError("Unexpected number of installed songs");
      result.putString(
          "stream", "Native dual-track, cover, duplicate and corrupt archive checks passed.");
      code = Activity.RESULT_OK;
    } catch (Throwable ex) {
      result.putString("stream", ex.toString());
    } finally {
      try {
        PackFiles.remove(scratch);
      } catch (IOException error) {
        result.putString("cleanup", error.toString());
      }
    }
    finish(code, result);
  }
}
