package com.lazarmarlin.americanatlas;

import android.content.Intent;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

/** The web code's handle on MessageWatch: set it up, and notify through it so nothing shows twice. */
@CapacitorPlugin(name = "MessageWatch")
public class MessageWatchPlugin extends Plugin {
    /** The plugin while the app's web code is loaded, for handing it pushes. */
    private static volatile MessageWatchPlugin live;

    /**
     * A message push while the app is open: tell the web code which chat, so an open chat pulls
     * it at once instead of waiting for its next check. Not kept for later: nothing to catch up on.
     */
    static void relayPoke(String what, String thread) {
        MessageWatchPlugin plugin = live;
        if (plugin == null || !MessageWatch.foreground) return;
        JSObject data = new JSObject();
        data.put("what", what == null ? "" : what);
        data.put("thread", thread == null ? "" : thread);
        plugin.notifyListeners("poke", data);
    }

    @Override
    public void load() {
        live = this;
        MessageWatch.foreground = true;
        MessageWatch.start(getContext());
        // Opened by tapping a message notification: say which chat.
        if (getActivity() != null) openFrom(getActivity().getIntent());
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        openFrom(intent);
    }

    private void openFrom(Intent intent) {
        if (intent == null) return;
        String thread = intent.getStringExtra(MessageWatch.EXTRA_THREAD);
        if (thread == null || thread.isEmpty()) return;
        intent.removeExtra(MessageWatch.EXTRA_THREAD);
        JSObject data = new JSObject();
        data.put("thread", thread);
        // Kept until the web code listens, for a cold start.
        notifyListeners("openThread", data, true);
    }

    @Override
    protected void handleOnResume() {
        MessageWatch.foreground = true;
    }

    @Override
    protected void handleOnPause() {
        MessageWatch.foreground = false;
        // Tracking turned on while the app was open: keep the minute checks going.
        MessageWatch.scheduleNext(getContext());
    }

    @PluginMethod
    public void configure(PluginCall call) {
        String url = call.getString("url", "");
        String token = call.getString("token", "");
        if (url.isEmpty() || token.isEmpty()) {
            call.reject("url and token are needed");
            return;
        }
        MessageWatch.configure(getContext(), url, token, strings(call.getArray("seen")));
        MessageWatch.setQuiet(getContext(), strings(call.getArray("quiet")));
        call.resolve();
    }

    @PluginMethod
    public void setQuiet(PluginCall call) {
        MessageWatch.setQuiet(getContext(), strings(call.getArray("quiet")));
        call.resolve();
    }

    @PluginMethod
    public void setTelegraphSound(PluginCall call) {
        MessageWatch.setTelegraphSound(getContext(), Boolean.TRUE.equals(call.getBoolean("on", false)));
        call.resolve();
    }

    @PluginMethod
    public void show(PluginCall call) {
        List<String[]> items = new ArrayList<>();
        JSArray list = call.getArray("items");
        if (list != null) {
            for (int i = 0; i < list.length(); i++) {
                JSONObject m = list.optJSONObject(i);
                if (m != null) {
                    int wpm = m.optInt("wpm", 0);
                    items.add(new String[] { m.optString("id"), m.optString("title"), m.optString("body"), m.optString("thread"), "", "", wpm > 0 ? String.valueOf(wpm) : "" });
                }
            }
        }
        MessageWatch.show(getContext(), items, strings(call.getArray("seen")), call.getInt("likes", -1));
        call.resolve();
    }

    @PluginMethod
    public void stop(PluginCall call) {
        MessageWatch.stop(getContext());
        call.resolve();
    }

    /** This phone's push token, or none when the build has no Firebase setup (or Play services). */
    @PluginMethod
    public void pushToken(PluginCall call) {
        android.content.Context ctx = getContext();
        try {
            if (com.google.firebase.FirebaseApp.getApps(ctx).isEmpty()) {
                JSObject out = new JSObject();
                out.put("token", null);
                out.put("reason", "not-set-up");
                call.resolve(out);
                return;
            }
            com.google.firebase.messaging.FirebaseMessaging.getInstance().getToken().addOnCompleteListener(task -> {
                JSObject out = new JSObject();
                if (task.isSuccessful() && task.getResult() != null) {
                    out.put("token", task.getResult());
                } else {
                    out.put("token", null);
                    out.put("reason", "unavailable");
                }
                call.resolve(out);
            });
        } catch (Exception e) {
            JSObject out = new JSObject();
            out.put("token", null);
            out.put("reason", "unavailable");
            call.resolve(out);
        }
    }

    /** For Settings: whether push is in use, and when the last poke arrived. */
    @PluginMethod
    public void pushStatus(PluginCall call) {
        JSObject out = new JSObject();
        out.put("on", MessageWatch.pushOn(getContext()));
        out.put("lastPoke", MessageWatch.lastPoke(getContext()));
        out.put("firebase", !com.google.firebase.FirebaseApp.getApps(getContext()).isEmpty());
        call.resolve();
    }

    /** The chat on screen, so a poke doesn't notify for it. Empty when none is open. */
    @PluginMethod
    public void setOpen(PluginCall call) {
        MessageWatch.openThread = call.getString("thread", "");
        // Reading that chat now: its notification (and the texts gathered in it) can go.
        MessageWatch.clearChat(getContext(), MessageWatch.openThread);
        call.resolve();
    }

    /** The server took the token and can send: lean on push once a poke arrives. */
    @PluginMethod
    public void setPushOn(PluginCall call) {
        MessageWatch.setPushOn(getContext(), Boolean.TRUE.equals(call.getBoolean("on", false)));
        call.resolve();
    }

    /** Encrypted chats: this phone's keys, so notifications can say what a message says (ChatKeys). */
    @PluginMethod
    public void setChatKeys(PluginCall call) {
        JSArray keys = call.getArray("keys");
        if (keys == null) {
            call.reject("No keys");
            return;
        }
        try {
            ChatKeys.store(getContext(), keys);
            call.resolve();
        } catch (Exception e) {
            call.reject(e.getMessage() == null ? "Couldn't keep the keys" : e.getMessage());
        }
    }

    @PluginMethod
    public void clearChatKeys(PluginCall call) {
        ChatKeys.clear(getContext());
        call.resolve();
    }

    @PluginMethod
    public void chatKeys(PluginCall call) {
        JSObject out = new JSObject();
        out.put("kids", new JSArray(ChatKeys.kids(getContext())));
        call.resolve(out);
    }

    @PluginMethod
    public void checkNow(PluginCall call) {
        new Thread(() -> {
            MessageWatch.check(getContext());
            call.resolve(new JSObject());
        }).start();
    }

    private static List<String> strings(JSONArray array) {
        List<String> out = new ArrayList<>();
        if (array == null) return out;
        for (int i = 0; i < array.length(); i++) {
            String s = array.optString(i, "");
            if (!s.isEmpty()) out.add(s);
        }
        return out;
    }
}
