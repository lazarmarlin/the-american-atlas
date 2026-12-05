package com.lazarmarlin.americanatlas;

import android.os.Build;
import android.view.HapticFeedbackConstants;
import android.view.View;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * A little tap you feel (src/lib/haptic.ts): the web view can't vibrate, so the page asks here.
 * Uses the phone's own feedback (follows its touch-vibration setting; no permission needed).
 */
@CapacitorPlugin(name = "Haptic")
public class HapticPlugin extends Plugin {
    /** kind: "tick" (a light one: a swipe reaching its point) or "press" (a long press). */
    @PluginMethod
    public void tap(PluginCall call) {
        String kind = call.getString("kind", "tick");
        getActivity().runOnUiThread(() -> {
            View view = getBridge().getWebView();
            if (view != null) {
                int effect = "press".equals(kind)
                    ? HapticFeedbackConstants.LONG_PRESS
                    : Build.VERSION.SDK_INT >= 30 ? HapticFeedbackConstants.CONFIRM : HapticFeedbackConstants.VIRTUAL_KEY;
                view.performHapticFeedback(effect);
            }
            call.resolve();
        });
    }
}
