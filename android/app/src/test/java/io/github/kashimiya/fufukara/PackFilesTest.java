package io.github.kashimiya.fufukara;

import static org.junit.Assert.*;

import java.io.*;
import java.util.*;
import java.util.zip.*;
import org.junit.Test;

public class PackFilesTest {
  @Test
  public void allowList() throws Exception {
    for (String bad :
        new String[] {
          "../lyrics.json",
          "/cover.png",
          "cover.jpg/../",
          "audio\\original.mp3",
          "audio/foo.wav",
          "audio/original.mp3.exe",
          "stage.js",
          "AUDIO/original.mp3",
          "audio/../original.mp3",
          "cover.svg"
        }) {
      assertThrows(IOException.class, () -> PackFiles.bound(bad));
    }
    assertEquals(PackFiles.MB * 144, PackFiles.bound("audio/instrumental.mp3"));
    assertEquals("00ff41", PackFiles.hex(new byte[] {0, -1, 65}));
  }

  @Test
  public void limitCopy() throws Exception {
    assertArrayEquals(
        new byte[] {5, 7}, PackFiles.read(new ByteArrayInputStream(new byte[] {5, 7}), 2));
    assertThrows(
        IOException.class, () -> PackFiles.read(new ByteArrayInputStream(new byte[2049]), 2048));
    assertThrows(IOException.class, () -> PackFiles.read(new ByteArrayInputStream(new byte[0]), 5));
  }

  @Test
  public void checkZipBeforeExtraction() throws Exception {
    File f = File.createTempFile("ffk", ".zip");
    try {
      try (ZipOutputStream z = new ZipOutputStream(new FileOutputStream(f))) {
        for (String name :
            new String[] {
              "manifest.json", "lyrics.json", "stage.json", "cover.jpg", "audio/original.mp3"
            }) {
          z.putNextEntry(new ZipEntry(name));
          z.write(1);
          z.closeEntry();
        }
      }
      try (ZipFile z = new ZipFile(f)) {
        assertEquals(5, PackFiles.list(z).size());
      }
    } finally {
      f.delete();
    }
  }
}
