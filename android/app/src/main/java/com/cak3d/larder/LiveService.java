package com.cak3d.larder;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;

import org.json.JSONObject;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import okhttp3.WebSocket;
import okhttp3.WebSocketListener;

// Keeps the list widget live: while the screen is on it listens on the household's channel and refreshes the moment
// anything changes. With the screen off it's asleep. Runs only while the widget is on the home screen.
public class LiveService extends Service {
    private static final String CHANNEL = "live-list";
    private static final int ID = 7722;
    private final Handler h = new Handler(Looper.getMainLooper());
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private OkHttpClient client;
    private WebSocket ws;
    private int ref = 0, tries = 0;
    private boolean on, stopped;
    private String topic = "";

    static void start(Context c) {
        SharedPreferences p = NoticeWorker.prefs(c);
        if (WidgetProvider.ids(c).length == 0 || p.getString("code", "").isEmpty() || !p.getBoolean("liveWidget", true)) return;
        try { Intent i = new Intent(c, LiveService.class); if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i); else c.startService(i); } catch (Exception ignored) { } // not allowed from the background right now: the next time the app opens it starts
    }

    private final BroadcastReceiver screen = new BroadcastReceiver() {
        @Override public void onReceive(Context c, Intent i) { if (Intent.ACTION_SCREEN_OFF.equals(i.getAction())) h.postDelayed(sleep, 60000); else wake(); }
    };
    private final Runnable sleep = this::disconnect;
    private final Runnable beat = new Runnable() { @Override public void run() { if (ws == null) return; send("phoenix", "heartbeat", "{}"); h.postDelayed(this, 25000); } };
    private final Runnable fetch = () -> io.execute(() -> { try { WidgetProvider.fetch(this); } catch (Exception ignored) { } try { NoticeWorker.checkNotices(this); } catch (Exception ignored) { } });
    private final Runnable again = this::connect;

    @Override
    public int onStartCommand(Intent in, int flags, int startId) {
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26) nm.createNotificationChannel(new NotificationChannel(CHANNEL, "Live list widget", NotificationManager.IMPORTANCE_MIN));
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, CHANNEL) : new Notification.Builder(this);
        b.setSmallIcon(R.drawable.ic_stat).setContentTitle("Shopping list is live").setOngoing(true).setShowWhen(false).setContentIntent(WidgetProvider.open(this, 14));
        try {
            if (Build.VERSION.SDK_INT >= 34) startForeground(ID, b.build(), ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE); else startForeground(ID, b.build());
        } catch (Exception e) { stopSelf(); return START_NOT_STICKY; }
        if (WidgetProvider.ids(this).length == 0 || !NoticeWorker.prefs(this).getBoolean("liveWidget", true)) { stopSelf(); return START_NOT_STICKY; }
        if (!on) {
            on = true;
            IntentFilter f = new IntentFilter(Intent.ACTION_SCREEN_ON); f.addAction(Intent.ACTION_SCREEN_OFF); f.addAction(Intent.ACTION_USER_PRESENT); registerReceiver(screen, f);
            if (((PowerManager) getSystemService(POWER_SERVICE)).isInteractive()) wake();
        }
        return START_STICKY;
    }
    private void wake() { h.removeCallbacks(sleep); tries = 0; refreshSoon(0); if (ws == null) connect(); }
    private void refreshSoon(long ms) { h.removeCallbacks(fetch); h.postDelayed(fetch, ms); }

    private void connect() {
        h.removeCallbacks(again);
        if (stopped || ws != null) return;
        SharedPreferences p = NoticeWorker.prefs(this);
        String code = p.getString("code", ""), url = p.getString("url", ""), key = p.getString("key", "");
        if (code.isEmpty() || url.isEmpty()) return;
        topic = "realtime:shelfstock-" + code;
        if (client == null) client = new OkHttpClient.Builder().readTimeout(0, TimeUnit.MILLISECONDS).build();
        final WebSocket[] mine = new WebSocket[1];
        mine[0] = ws = client.newWebSocket(new Request.Builder().url(url.replaceFirst("^http", "ws") + "/realtime/v1/websocket?apikey=" + key + "&vsn=1.0.0").build(), new WebSocketListener() {
            @Override public void onOpen(WebSocket w, Response r) { h.post(() -> { if (ws != mine[0]) return; tries = 0; send(topic, "phx_join", "{\"config\":{\"broadcast\":{\"self\":false},\"presence\":{\"key\":\"\"}}}"); h.removeCallbacks(beat); h.postDelayed(beat, 25000); }); }
            @Override public void onMessage(WebSocket w, String s) {
                if (!s.contains("broadcast")) return;
                try { JSONObject m = new JSONObject(s); if (!"broadcast".equals(m.optString("event"))) return; String ev = m.getJSONObject("payload").optString("event"); if ("changed".equals(ev) || "act".equals(ev)) h.post(() -> refreshSoon(700)); } catch (Exception ignored) { }
            }
            @Override public void onFailure(WebSocket w, Throwable t, Response r) { lost(mine[0]); }
            @Override public void onClosed(WebSocket w, int c, String why) { lost(mine[0]); }
            @Override public void onClosing(WebSocket w, int c, String why) { w.close(1000, null); }
        });
    }
    private void lost(WebSocket w) { h.post(() -> { if (ws != w) return; ws = null; h.removeCallbacks(beat); if (!stopped && ((PowerManager) getSystemService(POWER_SERVICE)).isInteractive()) h.postDelayed(again, Math.min(60000, 3000L << Math.min(4, tries++))); }); }
    private void send(String t, String event, String payload) { try { if (ws != null) ws.send("{\"topic\":" + JSONObject.quote(t) + ",\"event\":\"" + event + "\",\"payload\":" + payload + ",\"ref\":\"" + (++ref) + "\"}"); } catch (Exception ignored) { } }
    private void disconnect() { h.removeCallbacks(beat); h.removeCallbacks(again); WebSocket w = ws; ws = null; if (w != null) w.close(1000, null); }

    @Override public void onDestroy() { stopped = true; if (on) try { unregisterReceiver(screen); } catch (Exception ignored) { } h.removeCallbacksAndMessages(null); disconnect(); io.shutdown(); if (client != null) client.dispatcher().executorService().shutdown(); super.onDestroy(); }
    @Override public IBinder onBind(Intent i) { return null; }

    // after a restart of the phone
    public static class Boot extends BroadcastReceiver { @Override public void onReceive(Context c, Intent i) { if (Intent.ACTION_BOOT_COMPLETED.equals(i.getAction()) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(i.getAction())) start(c); } }
}
