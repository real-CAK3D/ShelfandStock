package com.cak3d.larder;

import android.app.AlarmManager;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

import org.json.JSONObject;

import java.util.Iterator;

// "Repeat until seen": a notice comes back every so often until it's opened, swiped away, answered with Got it,
// the widget's light is tapped, or it has repeated as many times as Settings allows.
public class RepeatReceiver extends BroadcastReceiver {
    static final String AGAIN = "com.cak3d.shelfandstock.AGAIN", GOTIT = "com.cak3d.shelfandstock.GOTIT";

    private static JSONObject all(Context c) { try { return new JSONObject(NoticeWorker.prefs(c).getString("repeat", "{}")); } catch (Exception e) { return new JSONObject(); } }
    private static void keep(Context c, JSONObject o) { NoticeWorker.prefs(c).edit().putString("repeat", o.toString()).commit(); }
    static boolean active(Context c, int id) { return all(c).has(String.valueOf(id)); }

    static synchronized void begin(Context c, int id, String title, String text, String kind) {
        try {
            JSONObject k = new JSONObject(NoticeWorker.prefs(c).getString("kinds", "{}"));
            int min = k.optInt("repMin", 0), times = k.optInt("repTimes", 3);
            if (min <= 0 || times <= 0 || !k.optBoolean("rep_" + kind, false)) return;
            JSONObject o = all(c); o.put(String.valueOf(id), new JSONObject().put("title", title).put("text", text).put("left", times)); keep(c, o);
            alarm(c, id, min);
        } catch (Exception ignored) { }
    }
    private static PendingIntent intent(Context c, int id, String action) {
        return PendingIntent.getBroadcast(c, id, new Intent(c, RepeatReceiver.class).setAction(action).putExtra("id", id), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
    static PendingIntent seen(Context c, int id) { return intent(c, id, GOTIT); }
    private static void alarm(Context c, int id, int min) {
        ((AlarmManager) c.getSystemService(Context.ALARM_SERVICE)).setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, System.currentTimeMillis() + min * 60000L, intent(c, id, AGAIN));
    }
    static synchronized void stop(Context c, int id) {
        JSONObject o = all(c); o.remove(String.valueOf(id)); keep(c, o);
        ((AlarmManager) c.getSystemService(Context.ALARM_SERVICE)).cancel(intent(c, id, AGAIN));
    }
    // the app was opened or the widget's light tapped: everything's been seen
    static synchronized void stopAll(Context c) {
        JSONObject o = all(c); NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        for (Iterator<String> k = o.keys(); k.hasNext(); ) { int id = Integer.parseInt(k.next()); ((AlarmManager) c.getSystemService(Context.ALARM_SERVICE)).cancel(intent(c, id, AGAIN)); nm.cancel(id); }
        if (o.length() > 0) keep(c, new JSONObject());
    }

    @Override
    public void onReceive(Context c, Intent in) {
        int id = in.getIntExtra("id", -1); if (id < 0) return;
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (GOTIT.equals(in.getAction())) { stop(c, id); nm.cancel(id); return; }
        if (!AGAIN.equals(in.getAction())) return;
        synchronized (RepeatReceiver.class) {
            try {
                JSONObject o = all(c), r = o.optJSONObject(String.valueOf(id)); if (r == null) return;
                JSONObject k = new JSONObject(NoticeWorker.prefs(c).getString("kinds", "{}")); int min = k.optInt("repMin", 0);
                if (min <= 0) { stop(c, id); return; }
                int left = r.getInt("left") - 1; r.put("left", left);
                nm.cancel(id); // so it makes its sound and buzz again
                NoticeWorker.notify(c, id, r.getString("title"), r.getString("text"));
                if (left > 0) { keep(c, o); alarm(c, id, min); } else { o.remove(String.valueOf(id)); keep(c, o); }
            } catch (Exception ignored) { }
        }
    }
}
