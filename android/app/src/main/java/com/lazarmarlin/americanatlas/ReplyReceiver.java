package com.lazarmarlin.americanatlas;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import androidx.core.app.RemoteInput;

/** The Reply button on a chat's notification: sends what was typed (MessageWatch.reply), off the main thread. */
public class ReplyReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context ctx, Intent intent) {
        Bundle results = RemoteInput.getResultsFromIntent(intent);
        CharSequence typed = results == null ? null : results.getCharSequence(MessageWatch.REPLY_KEY);
        String thread = intent.getStringExtra(MessageWatch.EXTRA_THREAD);
        if (typed == null || thread == null) return;
        String text = typed.toString().trim();
        if (text.isEmpty()) return;
        Context app = ctx.getApplicationContext();
        PendingResult done = goAsync();
        new Thread(() -> {
            try {
                MessageWatch.reply(app, thread, text);
            } finally {
                done.finish();
            }
        }).start();
    }
}
