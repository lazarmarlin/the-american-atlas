package com.lazarmarlin.americanatlas;

import android.app.NotificationManager;
import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioTrack;
import android.os.Build;
import android.os.VibrationEffect;
import android.os.Vibrator;
import java.util.ArrayList;
import java.util.List;

/**
 * Telegrams out loud (the chat's telegraph, morse.ts): a telegram's notification taps out its Morse,
 * so you can read it by ear without opening the phone. With the ringer on it beeps (at the
 * notification volume); on vibrate it buzzes the same rhythm; on silent or Do Not Disturb, nothing.
 * Same timing as the app: a dot is one unit, a dash three, a gap between letters three, between
 * words seven, a unit being 1200 / words-per-minute milliseconds.
 */
final class TelegraphSound {
    private static final int RATE = 22050;
    private static final double HZ = 680;
    /** Longer than this and the rest isn't played (it's in the notification to read). */
    private static final long MAX_MS = 60_000;
    private static final Object LOCK = new Object();
    private static volatile boolean playing = false;

    private TelegraphSound() {}

    /** Is a telegram made only of Morse: dots, dashes, spaces and word slashes? */
    static boolean isMorse(String text) {
        if (text == null) return false;
        String t = text.trim();
        return !t.isEmpty() && t.matches("[.\\-]+( +(/ +)?[.\\-]+)*");
    }

    /** What the phone will do now: "sound", "buzz" or "" (silent, Do Not Disturb). */
    static String how(Context ctx) {
        if (Build.VERSION.SDK_INT >= 23) {
            NotificationManager nm = ctx.getSystemService(NotificationManager.class);
            if (nm != null && nm.getCurrentInterruptionFilter() > NotificationManager.INTERRUPTION_FILTER_ALL) return "";
        }
        AudioManager am = ctx.getSystemService(AudioManager.class);
        if (am == null) return "";
        int mode = am.getRingerMode();
        if (mode == AudioManager.RINGER_MODE_NORMAL && am.getStreamVolume(AudioManager.STREAM_NOTIFICATION) > 0) return "sound";
        if (mode == AudioManager.RINGER_MODE_VIBRATE || mode == AudioManager.RINGER_MODE_NORMAL) return "buzz";
        return "";
    }

    /** On and off times in ms, starting with "on", for these telegrams one after another. */
    static List<long[]> marks(List<String[]> telegrams) {
        List<long[]> out = new ArrayList<>();
        long t = 0;
        for (String[] tg : telegrams) {
            double wpm = 12;
            try {
                wpm = Math.max(4, Math.min(40, Double.parseDouble(tg[1])));
            } catch (Exception ignored) {
                // The usual speed.
            }
            long u = Math.round(1200 / wpm);
            String[] words = tg[0].trim().split("\\s*/\\s*");
            for (int w = 0; w < words.length; w++) {
                if (w > 0) t += 4 * u;
                for (String letter : words[w].trim().split("\\s+")) {
                    for (int i = 0; i < letter.length(); i++) {
                        if (i > 0) t += u;
                        long len = letter.charAt(i) == '-' ? 3 * u : u;
                        if (t + len > MAX_MS) return out;
                        out.add(new long[] { t, len });
                        t += len;
                    }
                    t += 3 * u;
                }
            }
            t += 1200; // between telegrams
        }
        return out;
    }

    /** Tap these telegrams ({morse, wpm}) out, after a moment (so the notification shows first). */
    static void play(Context ctx, List<String[]> telegrams) {
        final Context app = ctx.getApplicationContext();
        final String how = how(app);
        if (how.isEmpty() || telegrams.isEmpty()) return;
        final List<long[]> marks = marks(telegrams);
        if (marks.isEmpty()) return;
        synchronized (LOCK) {
            if (playing) return; // one at a time: the next check plays any that came meanwhile
            playing = true;
        }
        new Thread(() -> {
            try {
                Thread.sleep(700);
                if ("sound".equals(how)) beep(marks);
                else buzz(app, marks);
            } catch (Exception ignored) {
                // Couldn't play: the notification's there to read.
            } finally {
                playing = false;
            }
        }, "telegraph").start();
    }

    private static void beep(List<long[]> marks) throws InterruptedException {
        long[] last = marks.get(marks.size() - 1);
        long totalMs = last[0] + last[1] + 60;
        int n = (int) (totalMs * RATE / 1000);
        short[] pcm = new short[n];
        int ramp = RATE * 5 / 1000;
        for (long[] m : marks) {
            int a = (int) (m[0] * RATE / 1000);
            int len = (int) (m[1] * RATE / 1000);
            for (int i = 0; i < len && a + i < n; i++) {
                double env = Math.min(1, Math.min(i, len - i) / (double) ramp);
                pcm[a + i] = (short) (Math.sin(2 * Math.PI * HZ * i / RATE) * env * 0.42 * Short.MAX_VALUE);
            }
        }
        AudioTrack track = new AudioTrack.Builder()
            .setAudioAttributes(new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build())
            .setAudioFormat(new AudioFormat.Builder()
                .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                .setSampleRate(RATE)
                .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                .build())
            .setTransferMode(AudioTrack.MODE_STATIC)
            .setBufferSizeInBytes(n * 2)
            .build();
        try {
            track.write(pcm, 0, n);
            track.play();
            Thread.sleep(totalMs + 200);
            track.stop();
        } finally {
            track.release();
        }
    }

    private static void buzz(Context app, List<long[]> marks) throws InterruptedException {
        Vibrator v = app.getSystemService(Vibrator.class);
        if (v == null || !v.hasVibrator()) return;
        // A waveform starts with a wait: then on, off, on, off…
        long[] timing = new long[marks.size() * 2];
        long at = 0;
        for (int i = 0; i < marks.size(); i++) {
            long[] m = marks.get(i);
            timing[2 * i] = Math.max(0, m[0] - at);
            timing[2 * i + 1] = m[1];
            at = m[0] + m[1];
        }
        if (Build.VERSION.SDK_INT >= 26) v.vibrate(VibrationEffect.createWaveform(timing, -1));
        else v.vibrate(timing, -1);
        Thread.sleep(at + 200);
    }
}
