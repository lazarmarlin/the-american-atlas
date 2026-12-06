package com.lazarmarlin.americanatlas;

import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.media.MediaMetadata;
import android.media.session.MediaController;
import android.media.session.MediaSessionManager;
import android.media.session.PlaybackState;
import android.os.Handler;
import android.os.Looper;
import android.service.notification.NotificationListenerService;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

/**
 * "Share what I'm listening to" (Settings): which song's playing on the phone (Spotify, YouTube
 * Music, anything with a media session), sent to the server when it changes, so friends see it by
 * your name in your chat. Android only lets an app see that with notification access, which is
 * what this service is for: it reads no notifications, only the media sessions.
 *
 * Posts {title, artist, app} to /api/now-playing (or {stopped: true}) with the device's token,
 * the same one the message check uses (MessageWatch). Nothing's sent while sharing is off.
 */
public class NowPlayingService extends NotificationListenerService {
    static final String PREFS = "AtlasNowPlaying";
    private static final long SETTLE_MS = 2500L;

    private MediaSessionManager sessions;
    private final List<MediaController> watched = new ArrayList<>();
    private final Handler main = new Handler(Looper.getMainLooper());
    private static final ExecutorService posts = Executors.newSingleThreadExecutor();
    private static volatile NowPlayingService running;

    private final MediaController.Callback onChange = new MediaController.Callback() {
        @Override
        public void onPlaybackStateChanged(PlaybackState state) {
            soon();
        }

        @Override
        public void onMetadataChanged(MediaMetadata metadata) {
            soon();
        }

        @Override
        public void onSessionDestroyed() {
            soon();
        }
    };

    private final MediaSessionManager.OnActiveSessionsChangedListener onSessions = (controllers) -> {
        watch(controllers);
        soon();
    };

    private final Runnable check = this::check;

    static boolean sharing(Context ctx) {
        return prefs(ctx).getBoolean("on", false);
    }

    static void setSharing(Context ctx, boolean on) {
        prefs(ctx).edit().putBoolean("on", on).remove("last").apply();
        if (!on) post(ctx, null);
        else if (running != null) running.soon();
    }

    /** What's playing now, if this app may see it: {title, artist, app}, or null. */
    static JSONObject current(Context ctx) {
        NowPlayingService s = running;
        return s == null ? null : s.playing();
    }

    private static SharedPreferences prefs(Context ctx) {
        return ctx.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    @Override
    public void onListenerConnected() {
        running = this;
        try {
            sessions = (MediaSessionManager) getSystemService(Context.MEDIA_SESSION_SERVICE);
            ComponentName me = new ComponentName(this, NowPlayingService.class);
            sessions.addOnActiveSessionsChangedListener(onSessions, me, main);
            watch(sessions.getActiveSessions(me));
        } catch (SecurityException e) {
            // No notification access (any more): nothing to see.
        }
        soon();
    }

    @Override
    public void onListenerDisconnected() {
        if (sessions != null) sessions.removeOnActiveSessionsChangedListener(onSessions);
        watch(null);
        if (running == this) running = null;
    }

    private void watch(List<MediaController> controllers) {
        for (MediaController c : watched) c.unregisterCallback(onChange);
        watched.clear();
        if (controllers == null) return;
        for (MediaController c : controllers) {
            c.registerCallback(onChange, main);
            watched.add(c);
        }
    }

    // Skipping through songs sends one update, once it's settled.
    private void soon() {
        main.removeCallbacks(check);
        main.postDelayed(check, SETTLE_MS);
    }

    /** The first session that's playing: its song, who it's by, and the app's name. */
    private JSONObject playing() {
        for (MediaController c : watched) {
            PlaybackState state = c.getPlaybackState();
            if (state == null || state.getState() != PlaybackState.STATE_PLAYING) continue;
            MediaMetadata meta = c.getMetadata();
            if (meta == null) continue;
            String title = meta.getString(MediaMetadata.METADATA_KEY_TITLE);
            if (title == null || title.trim().isEmpty()) continue;
            String artist = meta.getString(MediaMetadata.METADATA_KEY_ARTIST);
            if (artist == null || artist.isEmpty()) artist = meta.getString(MediaMetadata.METADATA_KEY_ALBUM_ARTIST);
            try {
                JSONObject out = new JSONObject();
                out.put("title", title.trim());
                out.put("artist", artist == null ? "" : artist.trim());
                out.put("app", appName(c.getPackageName()));
                return out;
            } catch (Exception ignored) {
                return null;
            }
        }
        return null;
    }

    private String appName(String pkg) {
        if (pkg == null) return "";
        switch (pkg) {
            case "com.spotify.music": return "Spotify";
            case "com.google.android.apps.youtube.music": return "YouTube Music";
            case "com.google.android.youtube": return "YouTube";
            case "com.apple.android.music": return "Apple Music";
            case "com.amazon.mp3": return "Amazon Music";
            case "com.pandora.android": return "Pandora";
            case "com.soundcloud.android": return "SoundCloud";
            case "deezer.android.app": return "Deezer";
            case "com.aspiro.tidal": return "Tidal";
            case "com.audible.application": return "Audible";
            case "com.google.android.apps.podcasts": return "Google Podcasts";
            case "au.com.shiftyjelly.pocketcasts": return "Pocket Casts";
            case "com.sec.android.app.music": return "Samsung Music";
            default:
                try {
                    PackageManager pm = getPackageManager();
                    ApplicationInfo info = pm.getApplicationInfo(pkg, 0);
                    return String.valueOf(pm.getApplicationLabel(info));
                } catch (Exception e) {
                    return "";
                }
        }
    }

    private void check() {
        if (!sharing(this)) return;
        JSONObject now = playing();
        String key = now == null ? "" : now.toString();
        SharedPreferences p = prefs(this);
        // Only a change is sent (and again now and then while the same song plays, so it stays fresh).
        long sentAt = p.getLong("sentAt", 0L);
        boolean stale = System.currentTimeMillis() - sentAt > 8 * 60_000L;
        if (key.equals(p.getString("last", null)) && !(now != null && stale)) return;
        p.edit().putString("last", key).putLong("sentAt", System.currentTimeMillis()).apply();
        post(this, now);
        // While a song plays, look again in a while (a long one stays fresh for friends).
        if (now != null) main.postDelayed(check, 9 * 60_000L);
    }

    /** Sends what's playing (null: nothing). Quietly gives up without signal or sign-in. */
    private static void post(Context ctx, JSONObject now) {
        String url = MessageWatch.apiUrl(ctx, "/api/now-playing");
        String token = MessageWatch.token(ctx);
        if (url.isEmpty() || token.isEmpty()) return;
        posts.execute(() -> {
            HttpURLConnection conn = null;
            try {
                JSONObject body = now != null ? now : new JSONObject().put("stopped", true);
                conn = (HttpURLConnection) new URL(url).openConnection();
                conn.setConnectTimeout(15_000);
                conn.setReadTimeout(15_000);
                conn.setRequestMethod("POST");
                conn.setDoOutput(true);
                conn.setRequestProperty("Authorization", "Bearer " + token);
                conn.setRequestProperty("Content-Type", "application/json");
                try (OutputStream out = conn.getOutputStream()) {
                    out.write(body.toString().getBytes(StandardCharsets.UTF_8));
                }
                conn.getResponseCode();
            } catch (Exception ignored) {
                // No signal: the next song change tries again.
            } finally {
                if (conn != null) conn.disconnect();
            }
        });
    }
}
