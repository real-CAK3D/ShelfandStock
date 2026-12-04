package com.cak3d.larder;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.RadialGradient;
import android.graphics.Shader;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;

// The shopping list on the home screen: ruled paper, everyone's own handwriting, a red marker scribble when something is
// crossed off, a light that flashes in different colors, and messages that scroll by.
public class WidgetProvider extends AppWidgetProvider {
    static final String TOGGLE = "com.cak3d.shelfandstock.TOGGLE", SEEN = "com.cak3d.shelfandstock.SEEN", FETCH = "com.cak3d.shelfandstock.FETCH";
    private static final long NEW_MS = 2 * 3600000L, NOTE_MS = 12 * 3600000L;

    static SharedPreferences prefs(Context c) { return NoticeWorker.prefs(c); }
    static int[] ids(Context c) { return AppWidgetManager.getInstance(c).getAppWidgetIds(new ComponentName(c, WidgetProvider.class)); }
    static JSONObject data(Context c) { try { return new JSONObject(prefs(c).getString("widget", "{}")); } catch (Exception e) { return new JSONObject(); } }

    @Override public void onUpdate(Context c, AppWidgetManager m, int[] ids) { refresh(c); LiveService.start(c); fetchLater(c); }
    @Override public void onEnabled(Context c) { LiveService.start(c); }
    @Override public void onDisabled(Context c) { c.stopService(new Intent(c, LiveService.class)); }
    @Override public void onAppWidgetOptionsChanged(Context c, AppWidgetManager m, int id, Bundle o) { refresh(c); }

    @Override
    public void onReceive(Context c, Intent in) {
        String a = in.getAction();
        if (TOGGLE.equals(a)) { toggle(c, in.getStringExtra("id")); return; }
        if (SEEN.equals(a)) { RepeatReceiver.stopAll(c); prefs(c).edit().putLong("widgetSeen", System.currentTimeMillis()).apply(); refresh(c); return; }
        if (FETCH.equals(a)) { fetchLater(c); return; }
        super.onReceive(c, in);
    }

    private void fetchLater(Context c) {
        final PendingResult r = goAsync(); final Context app = c.getApplicationContext();
        new Thread(() -> { try { fetch(app); } catch (Exception ignored) { } finally { if (r != null) r.finish(); } }).start();
    }

    // ---------- the shared list ----------
    static synchronized void fetch(Context c) throws Exception {
        SharedPreferences p = prefs(c);
        String code = p.getString("code", ""); if (code.isEmpty()) return;
        sendPending(c);
        JSONObject w = new JSONObject(NoticeWorker.post(p, "shelfstock_widget", new JSONObject().put("p_code", code).toString()));
        p.edit().putString("widget", w.toString()).putString("widgetNotes", String.valueOf(w.optJSONArray("notes"))).apply();
        refresh(c);
    }
    // what was crossed off here and hasn't reached the household yet
    private static void sendPending(Context c) throws Exception {
        SharedPreferences p = prefs(c);
        JSONObject todo = new JSONObject(p.getString("widgetTodo", "{}"));
        if (todo.length() == 0) return;
        List<String> keys = new ArrayList<>(); for (java.util.Iterator<String> k = todo.keys(); k.hasNext(); ) keys.add(k.next());
        for (String id : keys) NoticeWorker.post(p, "shelfstock_widget_check", new JSONObject().put("p_code", p.getString("code", "")).put("p_id", id).put("p_done", todo.getBoolean(id)).toString());
        JSONObject now = new JSONObject(p.getString("widgetTodo", "{}"));
        for (String id : keys) if (now.has(id) && now.getBoolean(id) == todo.getBoolean(id)) now.remove(id);
        p.edit().putString("widgetTodo", now.toString()).apply();
        tellOthers(p);
    }
    // the other phones pull right away
    private static void tellOthers(SharedPreferences p) {
        try {
            HttpURLConnection h = (HttpURLConnection) new URL(p.getString("url", "") + "/realtime/v1/api/broadcast").openConnection();
            h.setRequestMethod("POST"); h.setDoOutput(true); h.setConnectTimeout(8000); h.setReadTimeout(8000);
            h.setRequestProperty("apikey", p.getString("key", "")); h.setRequestProperty("Content-Type", "application/json");
            h.getOutputStream().write(new JSONObject().put("messages", new JSONArray().put(new JSONObject().put("topic", "shelfstock-" + p.getString("code", "")).put("event", "changed").put("payload", new JSONObject().put("by", "widget")))).toString().getBytes(StandardCharsets.UTF_8));
            h.getResponseCode(); h.disconnect();
        } catch (Exception ignored) { }
    }

    private void toggle(Context c, String id) {
        if (id == null) return;
        SharedPreferences p = prefs(c);
        try {
            JSONObject w = data(c); JSONArray l = w.optJSONArray("list"); if (l == null) return;
            for (int i = 0; i < l.length(); i++) {
                JSONObject e = l.getJSONObject(i); if (!id.equals(e.optString("id"))) continue;
                boolean done = !e.optBoolean("done"); e.put("done", done);
                JSONObject todo = new JSONObject(p.getString("widgetTodo", "{}")).put(id, done);
                p.edit().putString("widget", w.toString()).putString("widgetTodo", todo.toString()).commit();
            }
        } catch (Exception ignored) { }
        refresh(c);
        final PendingResult r = goAsync(); final Context app = c.getApplicationContext();
        new Thread(() -> { try { fetch(app); } catch (Exception ignored) { } finally { r.finish(); } }).start();
    }

    // ---------- the light and the messages ----------
    static final class Alert { String kind, text; long at; Alert(String k, String t, long a) { kind = k; text = t; at = a; } }
    static List<Alert> alerts(Context c) {
        List<Alert> out = new ArrayList<>();
        SharedPreferences p = prefs(c); JSONObject w = data(c); String me = p.getString("me", ""); long now = System.currentTimeMillis();
        try {
            JSONArray notes = new JSONArray(p.getString("widgetNotes", "[]"));
            for (int i = notes.length() - 1; i >= 0; i--) {
                JSONObject n = notes.getJSONObject(i); String kind = n.optString("kind"), by = n.optString("by"); long at = n.optLong("at"); JSONObject d = n.optJSONObject("data");
                if (me.equals(by)) continue;
                if (d != null && !d.optString("to").isEmpty() && !me.equals(d.optString("to"))) continue;
                String who = name(w, by), t = n.optString("text");
                if ("note".equals(kind) && now - at < NOTE_MS) out.add(new Alert("note", (who.isEmpty() ? "" : who + ": ") + t, at));
                else if (("request".equals(kind)) && now - at < NEW_MS) out.add(new Alert("new", t, at));
                else if ("atstore".equals(kind) && now - at < NEW_MS) out.add(new Alert("atstore", t, at));
                else if ("out".equals(kind) && now - at < NOTE_MS) out.add(new Alert("low", t, at));
            }
            JSONArray trips = w.optJSONArray("trips");
            if (trips != null) for (int i = 0; i < trips.length(); i++) {
                JSONObject t = trips.getJSONObject(i); if (me.equals(t.optString("by"))) continue;
                String day = t.optString("date"), today = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
                if (day.equals(today)) out.add(new Alert("trip", name(w, t.optString("by")) + " is going to " + (t.optString("store").isEmpty() ? "the store" : t.optString("store")) + " today", 0));
            }
            String low = names(w.optJSONArray("low")), bad = names(w.optJSONArray("bad"));
            if (!low.isEmpty()) out.add(new Alert("low", "Running low: " + low, 0));
            if (!bad.isEmpty()) out.add(new Alert("bad", "Use soon: " + bad, 0));
        } catch (Exception ignored) { }
        // off in the settings, or already seen (what's always true, like low stock, stays quiet for a day once seen)
        long seen = p.getLong("widgetSeen", 0); JSONObject lights; try { lights = new JSONObject(p.getString("lights", "{}")); } catch (Exception e) { lights = new JSONObject(); }
        List<Alert> keep = new ArrayList<>();
        for (Alert a : out) {
            JSONObject l = lights.optJSONObject(a.kind);
            if (l != null && !l.optBoolean("on", true)) continue;
            if (a.at > 0 ? a.at <= seen : now - seen < 86400000L) continue;
            keep.add(a);
        }
        return keep;
    }
    private static String names(JSONArray a) { if (a == null) return ""; StringBuilder b = new StringBuilder(); for (int i = 0; i < a.length() && i < 4; i++) b.append(i > 0 ? ", " : "").append(a.optString(i)); return b.toString(); }
    private static String name(JSONObject w, String id) { JSONArray m = w.optJSONArray("members"); if (m != null) for (int i = 0; i < m.length(); i++) if (id.equals(m.optJSONObject(i).optString("id"))) return m.optJSONObject(i).optString("n"); return ""; }
    static String name(JSONObject w, String id, String def) { String n = name(w, id); return n.isEmpty() ? def : n; }
    static int color(Context c, String kind) {
        String def = "note".equals(kind) ? "#e5352b" : "new".equals(kind) ? "#2f7df6" : "trip".equals(kind) ? "#f2c200" : "atstore".equals(kind) ? "#22b455" : "low".equals(kind) ? "#ff8a1f" : "#a24be0";
        try { return Color.parseColor(new JSONObject(prefs(c).getString("lights", "{}")).getJSONObject(kind).getString("c")); } catch (Exception e) { return Color.parseColor(def); }
    }
    private static Bitmap bulb(int color, boolean lit) {
        int s = 96; Bitmap b = Bitmap.createBitmap(s, s, Bitmap.Config.ARGB_8888); Canvas k = new Canvas(b); Paint p = new Paint(Paint.ANTI_ALIAS_FLAG); float m = s / 2f;
        if (lit) { p.setShader(new RadialGradient(m, m, m, new int[]{(color & 0xFFFFFF) | 0xCC000000, color & 0xFFFFFF}, new float[]{.35f, 1f}, Shader.TileMode.CLAMP)); k.drawCircle(m, m, m, p); p.setShader(null); }
        p.setColor(0xFF6B6255); k.drawCircle(m, m, s * .27f, p);
        int dim = lit ? color : Color.rgb(60 + Color.red(color) / 4, 56 + Color.green(color) / 4, 50 + Color.blue(color) / 4);
        p.setShader(new RadialGradient(m - s * .07f, m - s * .09f, s * .3f, lit ? Color.WHITE : 0xFFB9B0A0, dim, Shader.TileMode.CLAMP)); k.drawCircle(m, m, s * .23f, p);
        return b;
    }

    // ---------- drawing ----------
    static int inkOf(int hand) { return new int[]{0xFF23408E, 0xFF222222, 0xFF1F6B3A, 0xFF7A2B8F}[hand]; }
    static Typeface faceOf(Context c, int hand) {
        try { return androidx.core.content.res.ResourcesCompat.getFont(c, new int[]{R.font.hand_caveat, R.font.hand_reenie, R.font.hand_shadows, R.font.hand_gochi}[hand]); } catch (Exception e) { return Typeface.create("casual", Typeface.NORMAL); }
    }
    static float sizeOf(int hand) { return new float[]{25, 28, 21, 22}[hand]; }
    static PendingIntent open(Context c, int code) {
        return PendingIntent.getActivity(c, code, new Intent(c, MainActivity.class).putExtra("open", "list").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }
    static RemoteViews views(Context c, int id, Bundle opt) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget);
        float d = c.getResources().getDisplayMetrics().density;
        JSONArray list = data(c).optJSONArray("list"); int left = 0; if (list != null) for (int i = 0; i < list.length(); i++) if (!list.optJSONObject(i).optBoolean("done")) left++;
        // the heading, written by hand
        Bitmap t = Bitmap.createBitmap((int) (190 * d), (int) (44 * d), Bitmap.Config.ARGB_8888); Canvas k = new Canvas(t); Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        p.setTypeface(faceOf(c, 0)); p.setFakeBoldText(true); p.setTextSize(31 * d); p.setColor(0xFF3A2A18); k.drawText("Shopping list", 0, 31 * d, p); float tw = p.measureText("Shopping list");
        p.setTextSize(19 * d); p.setFakeBoldText(false); p.setColor(0xFF8A6A45); k.drawText(left > 0 ? " " + left : " ✓", Math.min(tw + 2 * d, 168 * d), 30 * d, p);
        p.setStyle(Paint.Style.STROKE); p.setStrokeWidth(1.8f * d); p.setColor(0xAA23408E); android.graphics.Path u = new android.graphics.Path(); u.moveTo(0, 38 * d); u.quadTo(tw * .4f, 34 * d, tw * .7f, 38 * d); u.quadTo(tw * .9f, 40 * d, tw, 36 * d); k.drawPath(u, p);
        v.setImageViewBitmap(R.id.widget_title, t);
        // the light
        List<Alert> al = alerts(c); List<String> kinds = new ArrayList<>(); for (String kd : new String[]{"note", "trip", "atstore", "new", "low", "bad"}) for (Alert a : al) if (a.kind.equals(kd) && !kinds.contains(kd)) kinds.add(kd);
        v.removeAllViews(R.id.widget_light);
        if (kinds.isEmpty()) { RemoteViews f = new RemoteViews(c.getPackageName(), R.layout.widget_light); f.setImageViewBitmap(R.id.light_img, bulb(0xFF9A9080, false)); v.addView(R.id.widget_light, f); }
        else for (String kd : kinds) for (int n = 0; n < ("note".equals(kd) ? 3 : 2); n++) for (int on = 1; on >= 0; on--) { RemoteViews f = new RemoteViews(c.getPackageName(), R.layout.widget_light); f.setImageViewBitmap(R.id.light_img, bulb(color(c, kd), on == 1)); v.addView(R.id.widget_light, f); }
        v.setInt(R.id.widget_light, "setFlipInterval", kinds.contains("note") ? 380 : 600);
        // the messages: pieces that follow each other across, so the whole line scrolls
        v.removeAllViews(R.id.widget_tick);
        StringBuilder sb = new StringBuilder(); for (String kd : kinds) for (Alert a : al) if (a.kind.equals(kd) && !a.text.trim().isEmpty()) sb.append(sb.length() > 0 ? " • " : "").append(a.text.trim());
        if (sb.length() > 0) {
            int wide = opt == null ? 250 : Math.max(180, opt.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 250)), chars = Math.max(16, (int) ((wide - 44) / 7.6f));
            List<String> parts = new ArrayList<>(); StringBuilder line = new StringBuilder();
            for (String word : sb.toString().split(" ")) { if (line.length() + word.length() + 1 > chars && line.length() > 0) { parts.add(line.toString()); line.setLength(0); } line.append(line.length() > 0 ? " " : "").append(word); }
            if (line.length() > 0) parts.add(line.toString());
            for (int i = 0; i < parts.size(); i++) parts.set(i, parts.get(i).replaceAll("^[ •]+|[ •]+$", ""));
            while (parts.size() > 14) parts.remove(parts.size() - 1);
            if (parts.size() < 2) parts.add("");
            for (String s : parts) { RemoteViews f = new RemoteViews(c.getPackageName(), R.layout.widget_tick); f.setTextViewText(R.id.tick_text, s); v.addView(R.id.widget_tick, f); }
            v.setViewVisibility(R.id.widget_tick, View.VISIBLE);
        } else v.setViewVisibility(R.id.widget_tick, View.GONE);
        // the lines
        Intent svc = new Intent(c, WidgetRows.class).putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id); svc.setData(Uri.parse(svc.toUri(Intent.URI_INTENT_SCHEME)));
        v.setRemoteAdapter(R.id.widget_rows, svc);
        v.setPendingIntentTemplate(R.id.widget_rows, PendingIntent.getBroadcast(c, 3, new Intent(c, WidgetProvider.class).setAction(TOGGLE), PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0)));
        v.setOnClickPendingIntent(R.id.widget_title, open(c, 11)); v.setOnClickPendingIntent(R.id.widget_add, open(c, 12)); v.setOnClickPendingIntent(R.id.widget_tick, open(c, 13));
        v.setOnClickPendingIntent(R.id.widget_light, PendingIntent.getBroadcast(c, 4, new Intent(c, WidgetProvider.class).setAction(SEEN), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        return v;
    }
    static void refresh(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c); int[] ids = ids(c);
        for (int id : ids) m.updateAppWidget(id, views(c, id, m.getAppWidgetOptions(id)));
        if (ids.length > 0) m.notifyAppWidgetViewDataChanged(ids, R.id.widget_rows);
    }
}
