package com.lazarmarlin.americanatlas;

import android.Manifest;
import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.service.notification.StatusBarNotification;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.os.Build;
import android.os.SystemClock;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.app.RemoteInput;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.security.SecureRandom;
import androidx.core.content.ContextCompat;
import androidx.work.Constraints;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.concurrent.TimeUnit;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Phone notifications for new messages and thumbs-up, checked natively.
 *
 * The web code's own check pauses once the app is in the background, so on
 * its own it only notified while the app was open. This checks /api/notify
 * every minute while tracking is on (an alarm, MessageAlarm, so it still runs
 * while the phone sleeps between location fixes), and every 15 minutes
 * through WorkManager otherwise. While the app is on screen the web code notifies instead (it knows
 * which chat is open), through show(), so both share one list of messages
 * already notified and nothing shows twice.
 */
final class MessageWatch {
    static final String CHANNEL = "messages";
    private static final String PREFS = "atlas.message-watch";
    private static final String WORK = "atlas-message-check";
    private static final long EVERY_MS = 60_000;
    /** Parked (GPS off) for this long with the app closed: check every 3 minutes instead (saves battery overnight). */
    private static final long PARKED_SLOW_AFTER_MS = 20 * 60_000;
    private static final long PARKED_EVERY_MS = 3 * 60_000;
    private static final int KEEP_SEEN = 200;

    /** The app is on screen (set by MessageWatchPlugin). */
    static volatile boolean foreground = false;

    /** The location plugin's own settings (LocationStore in @capgo/background-geolocation). */
    private static final String TRACKING_PREFS = "CapgoBackgroundGeolocationWatcher";

    private MessageWatch() {}

    /**
     * The server has a Firebase key. The minute-by-minute check stays on until a
     * poke actually arrives (pushHeard): a key alone does not mean the phone is
     * getting them, and turning the check off then left messages for an hour.
     */
    static boolean pushOn(Context ctx) {
        return prefs(ctx.getApplicationContext()).getBoolean("pushOn", false);
    }

    static boolean pushHeard(Context ctx) {
        return prefs(ctx.getApplicationContext()).getBoolean("pushHeard", false);
    }

    static void setPushOn(Context ctx, boolean on) {
        Context app = ctx.getApplicationContext();
        SharedPreferences.Editor edit = prefs(app).edit().putBoolean("pushOn", on);
        if (!on) edit.putBoolean("pushHeard", false);
        edit.apply();
        WorkManager.getInstance(app).cancelUniqueWork(WORK);
        start(app);
    }

    /** A poke woke this phone. Remember when, and on the first one drop the frequent alarm. */
    static void notePoke(Context ctx) {
        Context app = ctx.getApplicationContext();
        boolean first = !pushHeard(app);
        prefs(app).edit().putLong("lastPoke", System.currentTimeMillis()).putBoolean("pushHeard", true).putBoolean("pushOn", true).apply();
        if (!first) return;
        AlarmManager alarms = app.getSystemService(AlarmManager.class);
        if (alarms != null) alarms.cancel(MessageAlarm.intent(app));
        WorkManager.getInstance(app).cancelUniqueWork(WORK);
        start(app);
    }

    static long lastPoke(Context ctx) {
        return prefs(ctx.getApplicationContext()).getLong("lastPoke", 0L);
    }

    static void showPushTest(Context ctx) {
        post(ctx.getApplicationContext(), "push-test:" + System.currentTimeMillis(), "Push works", "This came through Firebase, so new messages will show even with the app closed.", "");
    }

    /** The chat on screen, so a poke doesn't buzz for a message you're reading. */
    static volatile String openThread = "";

    /** A new token from Firebase: back to checking on our own until the app registers it. */
    static void notePushToken(Context ctx, String token) {
        setPushOn(ctx, false);
    }

    private static SharedPreferences prefs(Context ctx) {
        return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    /** An address on the app's server next to the message check's ("/api/now-playing"), or "" before sign-in. */
    static String apiUrl(Context ctx, String path) {
        String url = prefs(ctx.getApplicationContext()).getString("url", "");
        int at = url.indexOf("/api/");
        return at < 0 ? "" : url.substring(0, at) + path;
    }

    /** This device's token for the server (as the message check uses), or "". */
    static String token(Context ctx) {
        return prefs(ctx.getApplicationContext()).getString("token", "");
    }

    static boolean configured(Context ctx) {
        SharedPreferences p = prefs(ctx);
        return !p.getString("url", "").isEmpty() && !p.getString("token", "").isEmpty();
    }

    static synchronized void configure(Context ctx, String url, String token, List<String> seen) {
        Context app = ctx.getApplicationContext();
        SharedPreferences p = prefs(app);
        LinkedHashSet<String> ids = seenIds(p);
        ids.addAll(seen);
        p.edit().putString("url", url).putString("token", token).putString("seen", join(ids)).apply();
        start(app);
    }

    /** Chats that should not buzz ("friend:<id>", "group:<id>"). */
    /** Telegrams out loud (TelegraphSound): set from the app's Alerts. */
    static void setTelegraphSound(Context ctx, boolean on) {
        prefs(ctx.getApplicationContext()).edit().putBoolean("telegraphSound", on).apply();
    }

    static synchronized void setQuiet(Context ctx, List<String> quiet) {
        prefs(ctx.getApplicationContext()).edit().putString("quiet", String.join("\n", quiet)).apply();
    }

    static synchronized void stop(Context ctx) {
        Context app = ctx.getApplicationContext();
        prefs(app).edit().remove("token").putBoolean("pushOn", false).putBoolean("pushHeard", false).apply();
        WorkManager.getInstance(app).cancelUniqueWork(WORK);
        AlarmManager alarms = app.getSystemService(AlarmManager.class);
        if (alarms != null) alarms.cancel(MessageAlarm.intent(app));
    }

    /** Tracking is on (the location service is running and posting fixes). */
    static boolean tracking(Context ctx) {
        SharedPreferences p = ctx.getApplicationContext().getSharedPreferences(TRACKING_PREFS, Context.MODE_PRIVATE);
        return p.getBoolean("enabled", false) && p.getString("url", null) != null;
    }

    /**
     * The next minute's check. Only while tracking or on screen: otherwise the
     * 15-minute WorkManager check is enough, and an alarm would wake the phone.
     */
    static void scheduleNext(Context ctx) {
        Context app = ctx.getApplicationContext();
        if (!configured(app) || !(foreground || tracking(app)) || (pushOn(app) && pushHeard(app))) return;
        AlarmManager alarms = app.getSystemService(AlarmManager.class);
        if (alarms == null) return;
        long every = EVERY_MS;
        long parkedSince = com.capgo.capacitor_background_geolocation.BackgroundGeolocationService.parkedSinceMs();
        if (!foreground && parkedSince > 0 && SystemClock.elapsedRealtime() - parkedSince > PARKED_SLOW_AFTER_MS) every = PARKED_EVERY_MS;
        alarms.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, SystemClock.elapsedRealtime() + every, MessageAlarm.intent(app));
    }

    /** Make sure both checks are running (safe to call often). */
    static synchronized void start(Context ctx) {
        final Context app = ctx.getApplicationContext();
        if (!configured(app)) return;
        Constraints online = new Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build();
        // A missed poke is still found within 15 minutes, not an hour.
        long minutes = 15;
        PeriodicWorkRequest work = new PeriodicWorkRequest.Builder(MessageCheckWorker.class, minutes, TimeUnit.MINUTES)
            .setConstraints(online)
            .build();
        WorkManager.getInstance(app).enqueueUniquePeriodicWork(WORK, ExistingPeriodicWorkPolicy.UPDATE, work);
        scheduleNext(app);
    }

    /** Ask the server what's new and notify anything not notified yet. */
    static void check(Context ctx) {
        Context app = ctx.getApplicationContext();
        SharedPreferences p = prefs(app);
        String url = p.getString("url", "");
        String token = p.getString("token", "");
        if (url.isEmpty() || token.isEmpty()) return;
        HttpURLConnection conn = null;
        try {
            conn = (HttpURLConnection) new URL(url).openConnection();
            conn.setConnectTimeout(15_000);
            conn.setReadTimeout(15_000);
            conn.setRequestProperty("Authorization", "Bearer " + token);
            conn.setRequestProperty("Accept", "application/json");
            int status = conn.getResponseCode();
            if (status == 401) return;
            if (status != 200) return;
            StringBuilder text = new StringBuilder();
            try (BufferedReader in = new BufferedReader(new InputStreamReader(conn.getInputStream(), "UTF-8"))) {
                String line;
                while ((line = in.readLine()) != null) text.append(line);
            }
            JSONObject body = new JSONObject(text.toString());
            JSONArray list = body.optJSONArray("messages");
            List<String[]> items = new ArrayList<>();
            List<String> all = new ArrayList<>();
            if (list != null) {
                for (int i = 0; i < list.length(); i++) {
                    JSONObject m = list.getJSONObject(i);
                    String said = m.optString("body");
                    // A telegram: its speed, for playing it out loud (TelegraphSound).
                    int wpm = m.optInt("wpm", 0);
                    // Encrypted: opened with this phone's key (ChatKeys), if it has it.
                    JSONObject sealed = m.optJSONObject("sealed");
                    if (sealed != null) {
                        String opened = ChatKeys.open(app, sealed);
                        if (opened != null) said = opened;
                        // A shared Critter post: its words, not the card's details on the last line.
                        int tag = said.lastIndexOf("\ncritter:{");
                        if (tag >= 0) said = said.substring(0, tag);
                        // A telegram: the dots and dashes, and its speed from the last line.
                        int tg = said.lastIndexOf("\ntelegram:{");
                        if (tg >= 0) {
                            try {
                                wpm = new JSONObject(said.substring(tg + 10)).optInt("wpm", 12);
                            } catch (Exception ignored) {
                                wpm = 12;
                            }
                            said = said.substring(0, tg);
                        }
                    }
                    items.add(new String[] {
                        m.optString("id"), m.optString("title"), said, m.optString("thread"),
                        m.optBoolean("picture") ? "1" : "", sealed != null ? sealed.toString() : "",
                        wpm > 0 ? String.valueOf(wpm) : "",
                    });
                    all.add(m.optString("id"));
                }
            }
            show(app, items, all, body.optInt("likes", -1));
        } catch (Exception ignored) {
            // Offline or the server is busy: next time.
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    /**
     * Notify the items (newest first: {id, title, body}) not notified yet,
     * then remember every id in seen. A thumbs-up count above the last one
     * gets its own notification.
     */
    static synchronized void show(Context ctx, List<String[]> items, List<String> seen, int likes) {
        Context app = ctx.getApplicationContext();
        SharedPreferences p = prefs(app);
        LinkedHashSet<String> ids = seenIds(p);
        List<String[]> fresh = new ArrayList<>();
        for (String[] item : items) if (!item[0].isEmpty() && !ids.contains(item[0])) fresh.add(item);
        // Telegrams out loud: tapped out after the notifications (which then don't ding as well).
        boolean outLoud = p.getBoolean("telegraphSound", false) && !TelegraphSound.how(app).isEmpty();
        List<String[]> telegrams = new ArrayList<>();
        for (int i = Math.min(fresh.size(), 3) - 1; i >= 0; i--) {
            String[] item = fresh.get(i);
            String thread = item.length > 3 ? item[3] : "";
            if (quietIds(p).contains(thread)) continue;
            // In that chat already: no banner. Still marked seen below.
            if (foreground && !openThread.isEmpty() && openThread.equals(thread)) continue;
            boolean telegram = outLoud && item.length > 6 && !item[6].isEmpty() && TelegraphSound.isMorse(item[2]);
            if (telegram) telegrams.add(new String[] { item[2], item[6] });
            // A photo: its preview in the notification (fetched now, while there's time).
            Bitmap picture = item.length > 4 && "1".equals(item[4]) ? loadPicture(app, thread, item[0], item.length > 5 ? item[5] : "") : null;
            postChat(app, item[1], item[2], thread, picture, !telegram);
        }
        if (!telegrams.isEmpty()) TelegraphSound.play(app, telegrams);
        for (String[] item : items) ids.add(item[0]);
        ids.addAll(seen);
        SharedPreferences.Editor edit = p.edit().putString("seen", join(ids));
        if (likes >= 0) {
            int before = p.getInt("likes", -1);
            if (before >= 0 && likes > before) post(app, "likes:" + likes, "New thumbs-up", "A friend liked one of your badges or check-ins.", "likes");
            edit.putInt("likes", likes);
        }
        edit.apply();
    }

    /** Extra on the notification's tap: which chat to open ("friend:<id>", "group:<id>" or "likes"). */
    static final String EXTRA_THREAD = "atlasThread";

    /** How many of a chat's texts its notification shows (the newest). */
    private static final int CHAT_LINES = 6;

    /** The notification id for a chat: one per chat, so texts in a row land in the same one. */
    private static int chatId(String thread) {
        return ("chat:" + thread).hashCode();
    }

    /** Is this notification still in the shade (not swiped away or tapped)? */
    private static boolean showing(Context ctx, int id) {
        if (Build.VERSION.SDK_INT < 23) return true;
        NotificationManager manager = ctx.getSystemService(NotificationManager.class);
        if (manager == null) return false;
        try {
            for (StatusBarNotification sbn : manager.getActiveNotifications()) if (sbn.getId() == id) return true;
        } catch (Exception ignored) {
            // Can't tell: start afresh.
        }
        return false;
    }

    /**
     * A text from a chat: added to that chat's notification if it's still up (back-to-back texts
     * read as one conversation, "3 new messages"), else a new one.
     */
    private static void postChat(Context ctx, String title, String body, String thread, Bitmap picture, boolean alert) {
        if (thread == null || thread.isEmpty()) {
            post(ctx, ("m:" + body.hashCode()).hashCode(), title, body, thread, null, 0, null, alert);
            return;
        }
        prefs(ctx).edit().putString("title:" + thread, title).apply();
        SharedPreferences p = prefs(ctx);
        int id = chatId(thread);
        String key = "lines:" + thread;
        JSONArray lines = new JSONArray();
        int count = 0;
        if (showing(ctx, id)) {
            try {
                lines = new JSONArray(p.getString(key, "[]"));
            } catch (Exception ignored) {
                lines = new JSONArray();
            }
            count = p.getInt("count:" + thread, lines.length());
        }
        lines.put(body);
        count += 1;
        JSONArray kept = new JSONArray();
        for (int i = Math.max(0, lines.length() - CHAT_LINES); i < lines.length(); i++) kept.put(lines.optString(i));
        p.edit().putString(key, kept.toString()).putInt("count:" + thread, count).apply();
        if (kept.length() <= 1) {
            // A photo on its own: shown big when the notification's opened up.
            NotificationCompat.Style big = picture != null ? new NotificationCompat.BigPictureStyle().bigPicture(picture).setSummaryText(body) : null;
            post(ctx, id, title, body, thread, big, 0, picture, alert);
            return;
        }
        post(ctx, id, title, body, thread, inbox(title, kept, count), count, picture, alert);
    }

    private static NotificationCompat.InboxStyle inbox(String title, JSONArray kept, int count) {
        NotificationCompat.InboxStyle style = new NotificationCompat.InboxStyle().setBigContentTitle(title);
        for (int i = 0; i < kept.length(); i++) style.addLine(kept.optString(i));
        if (count > kept.length()) style.setSummaryText((count - kept.length()) + " more");
        return style;
    }

    /** What a reply typed into a notification arrives under (RemoteInput). */
    static final String REPLY_KEY = "atlasReply";

    /**
     * A reply typed into a chat's notification (ReplyReceiver): sent with this device's token
     * (/api/notify-reply), locked here first when the chat is encrypted. The notification then
     * shows "You: …" (or why it didn't go), which also stops its spinner.
     */
    static void reply(Context ctx, String thread, String text) {
        Context app = ctx.getApplicationContext();
        String error = null;
        try {
            JSONObject body = new JSONObject().put("thread", thread).put("id", newId()).put("text", text);
            JSONObject[] answer = new JSONObject[1];
            int status = postJson(app, "/api/notify-reply", body, answer);
            if (status == 409 && answer[0] != null && answer[0].optJSONObject("seal") != null) {
                JSONObject seal = answer[0].getJSONObject("seal");
                JSONObject theirs = seal.optJSONObject("theirs");
                String sealed = theirs == null ? null : ChatKeys.seal(app, seal.optString("mine", ""), theirs.optString("kid", ""), theirs.optString("pub", ""), text);
                if (sealed == null) error = "This chat is encrypted: open it in the app to reply.";
                else {
                    body.put("sealed", sealed);
                    answer[0] = null;
                    status = postJson(app, "/api/notify-reply", body, answer);
                }
            }
            if (error == null && status == 401) error = "Open the app to sign in again.";
            else if (error == null && status != 200) error = answer[0] != null ? answer[0].optString("error", "Couldn't send.") : "Couldn't send.";
        } catch (Exception e) {
            error = "Couldn't send. Check your connection.";
        }
        replied(app, thread, text, error);
        if (error == null) MessageWatchPlugin.relayPoke("message", thread);
    }

    /** After a reply: "You: …" (or why it didn't go) added to the chat's notification, without buzzing again. */
    private static synchronized void replied(Context app, String thread, String text, String error) {
        SharedPreferences p = prefs(app);
        String key = "lines:" + thread;
        JSONArray lines;
        try {
            lines = new JSONArray(p.getString(key, "[]"));
        } catch (Exception ignored) {
            lines = new JSONArray();
        }
        lines.put(error == null ? "You: " + text : "Not sent: " + error);
        JSONArray kept = new JSONArray();
        for (int i = Math.max(0, lines.length() - CHAT_LINES); i < lines.length(); i++) kept.put(lines.optString(i));
        int count = p.getInt("count:" + thread, 0);
        p.edit().putString(key, kept.toString()).apply();
        String title = p.getString("title:" + thread, "Chat");
        post(app, chatId(thread), title, kept.optString(kept.length() - 1), thread, inbox(title, kept, Math.max(count, kept.length())), 0, null, false);
    }

    private static String newId() {
        String abc = "abcdefghijklmnopqrstuvwxyz0123456789";
        SecureRandom r = new SecureRandom();
        StringBuilder out = new StringBuilder("m-");
        for (int i = 0; i < 16; i++) out.append(abc.charAt(r.nextInt(abc.length())));
        return out.toString();
    }

    /** POST JSON with this device's token; the status, and the answer (when it's JSON) in out[0]. */
    private static int postJson(Context app, String path, JSONObject body, JSONObject[] out) throws Exception {
        String url = apiUrl(app, path);
        String token = token(app);
        if (url.isEmpty() || token.isEmpty()) return 401;
        HttpURLConnection conn = (HttpURLConnection) new URL(url).openConnection();
        try {
            conn.setConnectTimeout(4_000);
            conn.setReadTimeout(4_000);
            conn.setRequestMethod("POST");
            conn.setDoOutput(true);
            conn.setRequestProperty("Authorization", "Bearer " + token);
            conn.setRequestProperty("Content-Type", "application/json");
            try (OutputStream o = conn.getOutputStream()) {
                o.write(body.toString().getBytes("UTF-8"));
            }
            int status = conn.getResponseCode();
            InputStream in = status >= 400 ? conn.getErrorStream() : conn.getInputStream();
            if (in != null) {
                try {
                    out[0] = new JSONObject(new String(readAll(in), "UTF-8"));
                } catch (Exception ignored) {
                    out[0] = null;
                }
            }
            return status;
        } finally {
            conn.disconnect();
        }
    }

    private static byte[] readAll(InputStream in) throws Exception {
        try (InputStream s = in) {
            ByteArrayOutputStream buf = new ByteArrayOutputStream();
            byte[] chunk = new byte[8192];
            int n;
            while ((n = s.read(chunk)) > 0) {
                buf.write(chunk, 0, n);
                if (buf.size() > 600_000) throw new Exception("too big");
            }
            return buf.toByteArray();
        }
    }

    /** A photo message's preview (/api/notify-photo), opened here when the chat's encrypted; null when it can't be had. */
    private static Bitmap loadPicture(Context app, String thread, String id, String sealedJson) {
        String url = apiUrl(app, "/api/notify-photo?thread=" + java.net.URLEncoder.encode(thread) + "&id=" + java.net.URLEncoder.encode(id));
        String token = token(app);
        if (url.isEmpty() || token.isEmpty()) return null;
        HttpURLConnection conn = null;
        try {
            conn = (HttpURLConnection) new URL(url).openConnection();
            conn.setConnectTimeout(6_000);
            conn.setReadTimeout(6_000);
            conn.setRequestProperty("Authorization", "Bearer " + token);
            if (conn.getResponseCode() != 200) return null;
            byte[] bytes = readAll(conn.getInputStream());
            String type = conn.getContentType() == null ? "" : conn.getContentType();
            if (type.startsWith("application/octet-stream")) {
                if (sealedJson == null || sealedJson.isEmpty()) return null;
                bytes = ChatKeys.openBytes(app, new JSONObject(sealedJson), bytes);
                if (bytes == null) return null;
            }
            return BitmapFactory.decodeByteArray(bytes, 0, bytes.length);
        } catch (Exception e) {
            return null;
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    /** A chat's notification gone (the chat's been opened): its texts start over next time. */
    static void clearChat(Context ctx, String thread) {
        if (thread == null || thread.isEmpty()) return;
        Context app = ctx.getApplicationContext();
        prefs(app).edit().remove("lines:" + thread).remove("count:" + thread).apply();
        try {
            NotificationManagerCompat.from(app).cancel(chatId(thread));
        } catch (Exception ignored) {
            // Nothing to take down.
        }
    }

    private static void post(Context ctx, String key, String title, String body, String thread) {
        post(ctx, key.hashCode(), title, body, thread, null, 0, null, true);
    }

    private static void post(Context ctx, int id, String title, String body, String thread, NotificationCompat.Style style, int count, Bitmap picture, boolean alert) {
        if (Build.VERSION.SDK_INT >= 33 && ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return;
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationManager manager = ctx.getSystemService(NotificationManager.class);
            if (manager != null && manager.getNotificationChannel(CHANNEL) == null) {
                NotificationChannel channel = new NotificationChannel(CHANNEL, "Messages", NotificationManager.IMPORTANCE_HIGH);
                channel.setDescription("Texts and thumbs-up from friends.");
                manager.createNotificationChannel(channel);
            }
        }
        Intent open = new Intent(ctx, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        if (thread != null && !thread.isEmpty()) open.putExtra(EXTRA_THREAD, thread);
        PendingIntent tap = PendingIntent.getActivity(ctx, id, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        NotificationCompat.Builder n = new NotificationCompat.Builder(ctx, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_atlas)
            .setColor(0xFFE2B15A)
            .setContentTitle(title)
            .setContentText(count > 1 ? count + " new messages · " + body : body)
            .setStyle(style != null ? style : new NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setAutoCancel(true);
        if (tap != null) n.setContentIntent(tap);
        if (picture != null) n.setLargeIcon(picture);
        if (!alert) n.setSilent(true);
        // A chat: reply right from the notification.
        if (thread != null && (thread.startsWith("friend:") || thread.startsWith("group:"))) {
            Intent send = new Intent(ctx, ReplyReceiver.class).putExtra(EXTRA_THREAD, thread);
            int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
            PendingIntent replyTo = PendingIntent.getBroadcast(ctx, id, send, flags);
            RemoteInput input = new RemoteInput.Builder(REPLY_KEY).setLabel("Reply").build();
            n.addAction(new NotificationCompat.Action.Builder(R.drawable.ic_stat_atlas, "Reply", replyTo)
                .addRemoteInput(input)
                .setAllowGeneratedReplies(true)
                .setSemanticAction(NotificationCompat.Action.SEMANTIC_ACTION_REPLY)
                .setShowsUserInterface(false)
                .build());
        }
        try {
            if (count > 1) n.setNumber(count);
            NotificationManagerCompat.from(ctx).notify(id, n.build());
        } catch (SecurityException ignored) {
            // Notifications turned off.
        }
    }

    private static LinkedHashSet<String> quietIds(SharedPreferences p) {
        String raw = p.getString("quiet", "");
        LinkedHashSet<String> ids = new LinkedHashSet<>();
        if (!raw.isEmpty()) ids.addAll(Arrays.asList(raw.split("\n")));
        return ids;
    }

    private static LinkedHashSet<String> seenIds(SharedPreferences p) {
        String raw = p.getString("seen", "");
        LinkedHashSet<String> ids = new LinkedHashSet<>();
        if (!raw.isEmpty()) ids.addAll(Arrays.asList(raw.split("\n")));
        return ids;
    }

    private static String join(LinkedHashSet<String> ids) {
        List<String> list = new ArrayList<>(ids);
        if (list.size() > KEEP_SEEN) list = list.subList(list.size() - KEEP_SEEN, list.size());
        return String.join("\n", list);
    }
}
