package io.github.nardom6.tallypot;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;

/** Woken by the phone's alarm clock when a cooking timer ends, even if the app is closed. */
public final class TimerReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        Uri data = intent.getData();
        String action = intent.getAction();
        if (data == null || action == null) return;
        String id = data.getSchemeSpecificPart();
        String label = intent.getStringExtra(Timers.LABEL);
        if (Timers.RING.equals(action)) Timers.ring(context, id, label);
        else if (Timers.QUIET.equals(action)) Timers.quiet(context, id, label);
        else if (Timers.STOP.equals(action)) Timers.clear(context, id);
    }
}
