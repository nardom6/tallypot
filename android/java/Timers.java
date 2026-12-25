package io.github.nardom6.tallypot;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.graphics.drawable.Icon;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.service.notification.StatusBarNotification;

/** Cooking timers: a phone alarm for each one, and the notification that rings. */
final class Timers {
    static final String RING = "io.github.nardom6.tallypot.RING";
    static final String QUIET = "io.github.nardom6.tallypot.QUIET";
    static final String STOP = "io.github.nardom6.tallypot.STOP";
    static final String LABEL = "label";

    private static final String LOUD_CHANNEL = "timers";
    private static final String QUIET_CHANNEL = "finished";
    private static final int LOUD_NOTE = 1;
    private static final int QUIET_NOTE = 2;
    /** Rings this long if nobody stops it, then leaves a silent note behind. */
    private static final long RING_FOR = 3 * 60_000L;

    private Timers() {
    }

    static void set(Context context, String id, long end, String label) {
        if (id == null || id.isEmpty()) return;
        clear(context, id);
        channels(context);
        AlarmManager alarms = context.getSystemService(AlarmManager.class);
        PendingIntent ring = broadcast(context, RING, id, tidy(context, label));
        if (Build.VERSION.SDK_INT < 31 || alarms.canScheduleExactAlarms()) {
            try {
                alarms.setAlarmClock(new AlarmManager.AlarmClockInfo(end, openApp(context)), ring);
                return;
            } catch (SecurityException refused) {
                // Fall through: a slightly late alarm is better than none.
            }
        }
        alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, end, ring);
    }

    static void clear(Context context, String id) {
        if (id == null || id.isEmpty()) return;
        cancelAlarm(context, RING, id);
        cancelAlarm(context, QUIET, id);
        NotificationManager notes = context.getSystemService(NotificationManager.class);
        notes.cancel(id, LOUD_NOTE);
        notes.cancel(id, QUIET_NOTE);
    }

    static boolean canNotify(Context context) {
        NotificationManager notes = context.getSystemService(NotificationManager.class);
        if (!notes.areNotificationsEnabled()) return false;
        NotificationChannel loud = notes.getNotificationChannel(LOUD_CHANNEL);
        return loud == null || loud.getImportance() >= NotificationManager.IMPORTANCE_DEFAULT;
    }

    static void ring(Context context, String id, String label) {
        channels(context);
        Notification note = note(context, LOUD_CHANNEL, label)
                .setDeleteIntent(broadcast(context, STOP, id, label))
                .addAction(new Notification.Action.Builder(Icon.createWithResource(context, R.drawable.ic_notify),
                        context.getString(R.string.timer_stop), broadcast(context, STOP, id, label)).build())
                .build();
        note.flags |= Notification.FLAG_INSISTENT;
        context.getSystemService(NotificationManager.class).notify(id, LOUD_NOTE, note);
        context.getSystemService(AlarmManager.class).setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,
                System.currentTimeMillis() + RING_FOR, broadcast(context, QUIET, id, label));
    }

    static void quiet(Context context, String id, String label) {
        NotificationManager notes = context.getSystemService(NotificationManager.class);
        for (StatusBarNotification shown : notes.getActiveNotifications()) {
            if (shown.getId() == LOUD_NOTE && id.equals(shown.getTag())) {
                notes.cancel(id, LOUD_NOTE);
                notes.notify(id, QUIET_NOTE, note(context, QUIET_CHANNEL, label).build());
                return;
            }
        }
    }

    /** Also called when the app starts, so the channels are there to be adjusted in the phone's settings. */
    static void channels(Context context) {
        NotificationChannel loud = new NotificationChannel(LOUD_CHANNEL,
                context.getString(R.string.channel_timers), NotificationManager.IMPORTANCE_HIGH);
        loud.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM), new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_ALARM)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build());
        loud.enableVibration(true);
        loud.setVibrationPattern(new long[]{0, 500, 300, 500, 700});
        loud.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        NotificationChannel quiet = new NotificationChannel(QUIET_CHANNEL,
                context.getString(R.string.channel_finished), NotificationManager.IMPORTANCE_LOW);
        NotificationManager notes = context.getSystemService(NotificationManager.class);
        notes.createNotificationChannel(loud);
        notes.createNotificationChannel(quiet);
    }

    private static Notification.Builder note(Context context, String channel, String label) {
        String text = tidy(context, label);
        return new Notification.Builder(context, channel)
                .setSmallIcon(R.drawable.ic_notify)
                .setColor(context.getColor(R.color.brand))
                .setContentTitle(context.getString(R.string.timer_done))
                .setContentText(text)
                .setStyle(new Notification.BigTextStyle().bigText(text))
                .setCategory(Notification.CATEGORY_ALARM)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setShowWhen(true)
                .setAutoCancel(true)
                .setContentIntent(openApp(context));
    }

    private static String tidy(Context context, String label) {
        String text = label == null ? "" : label.replaceAll("\\s+", " ").trim();
        if (text.isEmpty()) return context.getString(R.string.timer_default);
        return text.length() > 160 ? text.substring(0, 160) : text;
    }

    private static PendingIntent openApp(Context context) {
        Intent open = new Intent(context, MainActivity.class)
                .setAction(Intent.ACTION_MAIN)
                .addCategory(Intent.CATEGORY_LAUNCHER)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(context, 0, open,
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    /** The timer id is the intent's data, so two timers can never share a PendingIntent. */
    private static Intent intent(Context context, String action, String id) {
        return new Intent(action, Uri.fromParts("timer", id, null), context, TimerReceiver.class)
                .addFlags(Intent.FLAG_RECEIVER_FOREGROUND);
    }

    private static PendingIntent broadcast(Context context, String action, String id, String label) {
        return PendingIntent.getBroadcast(context, 0, intent(context, action, id).putExtra(LABEL, label),
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private static void cancelAlarm(Context context, String action, String id) {
        PendingIntent pending = PendingIntent.getBroadcast(context, 0, intent(context, action, id),
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_NO_CREATE);
        if (pending == null) return;
        context.getSystemService(AlarmManager.class).cancel(pending);
        pending.cancel();
    }
}
