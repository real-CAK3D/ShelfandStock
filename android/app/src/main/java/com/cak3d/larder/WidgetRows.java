package com.cak3d.larder;

import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Path;
import android.os.Bundle;
import android.widget.RemoteViews;
import android.widget.RemoteViewsService;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;
import java.util.Random;

// The widget's lines, drawn: ruled paper, a pen per person, a red marker scribble over what's crossed off.
public class WidgetRows extends RemoteViewsService {
    @Override public RemoteViewsFactory onGetViewFactory(Intent in) { return new Rows(getApplicationContext(), in.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, 0)); }

    static final class Rows implements RemoteViewsFactory {
        private final Context c; private final int widget; private List<JSONObject> rows = new ArrayList<>(); private JSONArray members = new JSONArray(); private int width = 280, words = 280;
        Rows(Context c, int widget) { this.c = c; this.widget = widget; }
        @Override public void onCreate() { }
        @Override public void onDestroy() { }
        @Override public void onDataSetChanged() {
            List<JSONObject> open = new ArrayList<>(), done = new ArrayList<>(); JSONObject w = WidgetProvider.data(c); JSONArray l = w.optJSONArray("list");
            JSONObject todo; try { todo = new JSONObject(WidgetProvider.prefs(c).getString("widgetTodo", "{}")); } catch (Exception e) { todo = new JSONObject(); }
            if (l != null) for (int i = 0; i < l.length(); i++) { JSONObject e = l.optJSONObject(i); if (e == null) continue; try { if (todo.has(e.optString("id"))) e.put("done", todo.getBoolean(e.optString("id"))); } catch (Exception ignored) { } (e.optBoolean("done") ? done : open).add(e); }
            // more than one store: each gets its own heading, and things from anywhere go last
            java.util.TreeMap<String, List<JSONObject>> by = new java.util.TreeMap<>((x, y) -> x.isEmpty() == y.isEmpty() ? x.compareToIgnoreCase(y) : x.isEmpty() ? 1 : -1);
            for (JSONObject e : open) { String s = e.optString("st", ""); if ("null".equals(s)) s = ""; if (!by.containsKey(s)) by.put(s, new ArrayList<>()); by.get(s).add(e); }
            List<JSONObject> out = new ArrayList<>();
            for (java.util.Map.Entry<String, List<JSONObject>> g : by.entrySet()) { if (by.size() > 1) try { out.add(new JSONObject().put("head", g.getKey().isEmpty() ? "Anywhere" : g.getKey()).put("left", g.getValue().size()).put("id", "h-" + g.getKey())); } catch (Exception ignored) { } out.addAll(g.getValue()); }
            out.addAll(done); rows = out; members = w.optJSONArray("members") == null ? new JSONArray() : w.optJSONArray("members");
            Bundle o = AppWidgetManager.getInstance(c).getAppWidgetOptions(widget); words = Math.max(180, o == null ? 280 : o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 280)); width = Math.max(words, Math.min(620, o == null ? 0 : o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH, 0))); // the rules run the full width, the words fit the narrow one
        }
        @Override public int getCount() { return Math.max(rows.size(), 6) + 1; } // blank ruled lines to fill the page
        @Override public RemoteViews getLoadingView() { return new RemoteViews(c.getPackageName(), R.layout.widget_row); }
        @Override public int getViewTypeCount() { return 1; }
        @Override public long getItemId(int i) { return i < rows.size() ? rows.get(i).optString("id").hashCode() : -1 - i; }
        @Override public boolean hasStableIds() { return true; }

        @Override public RemoteViews getViewAt(int i) {
            RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_row);
            JSONObject e = i < rows.size() ? rows.get(i) : null;
            v.setImageViewBitmap(R.id.row_img, line(e, i == 0 && rows.isEmpty()));
            if (e != null && e.has("head")) v.setContentDescription(R.id.row_img, e.optString("head"));
            else if (e != null) {
                v.setContentDescription(R.id.row_img, e.optString("n") + (e.optBoolean("done") ? ", crossed off" : ""));
                v.setOnClickFillInIntent(R.id.row_root, new Intent().putExtra("id", e.optString("id")));
            }
            return v;
        }
        private int hand(String by) { for (int i = 0; i < members.length(); i++) if (by.equals(members.optJSONObject(i).optString("id"))) return i % 4; return 0; }

        private Bitmap line(JSONObject e, boolean empty) {
            float d = Math.min(2.5f, c.getResources().getDisplayMetrics().density); int w = (int) (width * d), h = (int) (44 * d);
            Bitmap b = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888); b.setDensity((int) (160 * d)); Canvas k = new Canvas(b); Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
            p.setStrokeWidth(d); p.setColor(0x553A78C2); k.drawLine(0, h - 5 * d, w, h - 5 * d, p); // the rule
            p.setStrokeWidth(1.2f * d); p.setColor(0x66D0454C); k.drawLine(34 * d, 0, 34 * d, h, p);  // the red margin
            if (e == null) { if (empty) { p.setTypeface(WidgetProvider.faceOf(c, 0)); p.setTextSize(24 * d); p.setColor(0xFF8A7A60); k.drawText("Nothing on the list", 44 * d, h - 12 * d, p); } return b; }
            if (e.has("head")) {
                p.setTypeface(WidgetProvider.faceOf(c, 0)); p.setFakeBoldText(true); p.setTextSize(26 * d); p.setColor(0xFFB3261E); String hd = e.optString("head"); float hx = 42 * d, hy = h - 12 * d, hw = p.measureText(hd); k.drawText(hd, hx, hy, p);
                p.setStyle(Paint.Style.STROKE); p.setStrokeWidth(2 * d); Path ul = new Path(); ul.moveTo(hx - 2 * d, hy + 4 * d); ul.quadTo(hx + hw * .5f, hy + 1 * d, hx + hw + 4 * d, hy + 4 * d); k.drawPath(ul, p); ul.reset(); ul.moveTo(hx + 4 * d, hy + 7 * d); ul.quadTo(hx + hw * .6f, hy + 5 * d, hx + hw, hy + 7 * d); k.drawPath(ul, p); return b;
            }
            boolean done = e.optBoolean("done"); int hand = hand(e.optString("by")); Random r = new Random(e.optString("id").hashCode());
            // a hand-drawn box in the margin
            p.setStyle(Paint.Style.STROKE); p.setStrokeWidth(1.6f * d); p.setColor(WidgetProvider.inkOf(hand)); p.setAlpha(done ? 130 : 210); p.setStrokeCap(Paint.Cap.ROUND);
            float x = 10 * d, y = 13 * d, s = 16 * d, j = 1.4f * d; Path bx = new Path(); bx.moveTo(x + jit(r, j), y + jit(r, j)); bx.lineTo(x + s + jit(r, j), y + jit(r, j)); bx.lineTo(x + s + jit(r, j), y + s + jit(r, j)); bx.lineTo(x + jit(r, j), y + s + jit(r, j)); bx.lineTo(x + jit(r, j), y - d); k.drawPath(bx, p);
            // the words, very slightly crooked like a person wrote them
            String q = e.optString("q"), u = e.optString("u"); boolean one = q.isEmpty() || "1".equals(q) || "1.0".equals(q);
            String text = e.optString("n") + (one ? "" : "  x" + q.replaceAll("\\.0$", "") + ("ea".equals(u) || u.isEmpty() ? "" : " " + u));
            p.setStyle(Paint.Style.FILL); p.setTypeface(WidgetProvider.faceOf(c, hand)); p.setFakeBoldText(hand == 0); p.setTextSize(WidgetProvider.sizeOf(hand) * d); p.setColor(WidgetProvider.inkOf(hand)); p.setAlpha(done ? 150 : 255);
            float max = (words - 52) * d; if (p.measureText(text) > max) { float f = Math.max(.72f, max / p.measureText(text)); p.setTextSize(p.getTextSize() * f); while (text.length() > 4 && p.measureText(text + "…") > max) text = text.substring(0, text.length() - 1); if (p.measureText(text) > max * .98f) text = text + "…"; }
            float tx = 42 * d + r.nextFloat() * 4 * d, base = h - 12 * d, tw = p.measureText(text); k.save(); k.rotate((r.nextFloat() - .5f) * 1.5f, tx, base); k.drawText(text, tx, base, p); k.restore();
            if (done) {
                // the marker: back and forth, a little wild, see-through where it doesn't overlap
                Paint m = new Paint(Paint.ANTI_ALIAS_FLAG); m.setStyle(Paint.Style.STROKE); m.setStrokeCap(Paint.Cap.ROUND); m.setStrokeJoin(Paint.Join.ROUND); m.setColor(0xFFD8232A); m.setAlpha(165); m.setStrokeWidth(4.2f * d);
                Path z = new Path(); float l = tx - 5 * d, rr = Math.min(w - 4 * d, tx + tw + 7 * d), mid = base - 8 * d; int passes = 3 + r.nextInt(2); z.moveTo(l, mid + jit(r, 4 * d));
                for (int n = 0; n < passes; n++) { float to = n % 2 == 0 ? rr : l, fr = n % 2 == 0 ? l : rr, yy = mid + (n - passes / 2f) * 3.6f * d; z.cubicTo(fr + (to - fr) * .33f, yy + jit(r, 5 * d), fr + (to - fr) * .66f, yy + jit(r, 5 * d), to + jit(r, 5 * d), yy + jit(r, 3 * d)); }
                k.drawPath(z, m);
                // and a check in the box
                m.setStrokeWidth(3 * d); m.setAlpha(210); Path ck = new Path(); ck.moveTo(x + 1 * d, y + 8 * d); ck.quadTo(x + 5 * d, y + 12 * d, x + 7 * d, y + 16 * d); ck.quadTo(x + 12 * d, y + 4 * d, x + 22 * d, y - 3 * d); k.drawPath(ck, m);
            }
            return b;
        }
        private static float jit(Random r, float a) { return (r.nextFloat() - .5f) * 2 * a; }
    }
}
