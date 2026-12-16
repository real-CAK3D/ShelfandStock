package com.cak3d.larder;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

import org.json.JSONArray;
import org.json.JSONObject;
import org.json.JSONTokener;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;

// A store's own website, with the person's own sign-in, for making a cart. Three jobs:
//   find: look products up on Hannaford's page and hand them back to choose from
//   fill: put the chosen ones in the cart there, after a tap here, then stay on the cart so the person checks out
//   walk: open each thing on any store's page in turn; the person taps the store's own Add to cart
// The site gets no bridge to the app. The only script ever run in it is carts/hannaford.js from this APK, only on
// hannaford.com. Nothing here signs in, pays, or presses the order button.
public class CartPageActivity extends Activity {
    static final String EXTRA_JOB = "job", EXTRA_RESULT = "result";
    private static final String BAR = "#2A180D", INK = "#FBF5EA";

    private WebView web;
    private TextView status;
    private Button main, side;
    private JSONObject job;
    private String mode = "", script = "", cartUrl = "";
    private boolean pageReady, started, finished, atCart, refused;
    private int step, quiet;
    private final JSONArray added = new JSONArray(), skipped = new JSONArray();
    private JSONObject result = new JSONObject();
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable poll = new Runnable() {
        @Override public void run() {
            if (web == null) return;
            if (started && !finished) web.evaluateJavascript("(function(){var s=window.__ssCart;return s?JSON.stringify({state:s.state,i:s.i,n:s.n,note:String(s.note||'').slice(0,80),out:s.state==='done'?s.out:null}):''})()", CartPageActivity.this::onPoll);
            handler.postDelayed(this, 700);
        }
    };

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        String url;
        try {
            job = new JSONObject(getIntent().getStringExtra(EXTRA_JOB));
            mode = job.getString("mode"); cartUrl = job.optString("cartUrl");
            url = "walk".equals(mode) ? job.getJSONArray("lines").getJSONObject(0).getString("url") : job.getString("url");
            if (!"walk".equals(mode)) script = asset("www/carts/hannaford.js");
        } catch (Exception e) { finish(); return; }
        if (!url.startsWith("https://") || (!"walk".equals(mode) && !hannaford(url))) { finish(); return; }

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.parseColor(BAR));
        root.setOnApplyWindowInsetsListener((v, insets) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets i = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.ime() | WindowInsets.Type.displayCutout());
                v.setPadding(i.left, i.top, i.right, i.bottom);
            } else v.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(), insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            return insets;
        });
        int pad = dp(8);
        LinearLayout top = new LinearLayout(this);
        top.setGravity(Gravity.CENTER_VERTICAL);
        top.setPadding(pad, pad, pad, pad);
        Button close = new Button(this);
        close.setText("✕");
        close.setContentDescription("Back to Shelf & Stock");
        close.setOnClickListener(v -> done());
        top.addView(close, new LinearLayout.LayoutParams(dp(52), dp(44)));
        TextView title = new TextView(this);
        title.setText(job.optString("title"));
        title.setTextColor(Color.parseColor(INK));
        title.setTextSize(17);
        title.setSingleLine(true);
        title.setPadding(pad, 0, 0, 0);
        top.addView(title, new LinearLayout.LayoutParams(0, -2, 1f));
        if ("walk".equals(mode)) { // some stores turn an app's page away; their site still opens in the phone's browser
            Button out = new Button(this);
            out.setText("Browser ↗"); out.setAllCaps(false);
            out.setOnClickListener(v -> { JSONObject l = job.optJSONArray("lines").optJSONObject(step); String u = l == null ? cartUrl : l.optString("url"); if (u.startsWith("https://")) try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(u))); } catch (android.content.ActivityNotFoundException e) { say("No browser found on this phone."); } });
            top.addView(out, new LinearLayout.LayoutParams(-2, dp(44)));
        }
        root.addView(top);

        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                String scheme = req.getUrl().getScheme(); // stay on the web
                return !"https".equals(scheme) && !"http".equals(scheme);
            }
            @Override public void onPageStarted(WebView view, String u, android.graphics.Bitmap icon) { pageReady = false; }
            @Override public void onPageFinished(WebView view, String u) {
                pageReady = true;
                // the page changed under a job that was running: it starts over, which changes nothing twice
                if (started && !finished) handler.postDelayed(CartPageActivity.this::run, 1200);
                else if ("find".equals(mode) && !started) { started = true; handler.postDelayed(CartPageActivity.this::run, 1500); }
            }
        });
        if ((getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0) WebView.setWebContentsDebuggingEnabled(true);
        root.addView(web, new LinearLayout.LayoutParams(-1, 0, 1f));

        LinearLayout bottom = new LinearLayout(this);
        bottom.setOrientation(LinearLayout.VERTICAL);
        bottom.setPadding(dp(12), pad, dp(12), pad);
        status = new TextView(this);
        status.setTextColor(Color.parseColor(INK));
        status.setTextSize(16);
        bottom.addView(status);
        LinearLayout row = new LinearLayout(this);
        side = new Button(this); side.setAllCaps(false); side.setTextSize(16);
        main = new Button(this); main.setAllCaps(false); main.setTextSize(16);
        row.addView(side, new LinearLayout.LayoutParams(0, dp(52), 1f));
        row.addView(main, new LinearLayout.LayoutParams(0, dp(52), 1.6f));
        bottom.addView(row);
        root.addView(bottom);
        setContentView(root);

        if ("fill".equals(mode)) {
            say("Sign in up here if you want your own coupons and rewards. Then tap Fill my cart.");
            side.setVisibility(View.GONE);
            main.setText("🛒 Fill my cart (" + job.optJSONArray("lines").length() + ")");
            main.setOnClickListener(v -> { if (!pageReady) { say("One moment, the page is still loading."); return; } main.setEnabled(false); started = true; quiet = 0; run(); });
        } else if ("find".equals(mode)) {
            say("Opening Hannaford…");
            row.setVisibility(View.GONE);
        } else showStep();
        web.loadUrl(url);
    }

    private static boolean hannaford(String url) {
        if (url == null) return false;
        Uri u = Uri.parse(url); String h = u.getHost();
        return "https".equals(u.getScheme()) && h != null && (h.equals("hannaford.com") || h.endsWith(".hannaford.com"));
    }
    private String asset(String path) throws Exception {
        try (InputStream in = getAssets().open(path)) { ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] b = new byte[8192]; int n; while ((n = in.read(b)) > 0) o.write(b, 0, n); return o.toString("UTF-8"); }
    }
    private int dp(int v) { return Math.round(v * getResources().getDisplayMetrics().density); }
    private void say(String t) { status.setText(t); }

    // ---- find and fill, on Hannaford's page ----
    private void run() {
        if (web == null || finished || !hannaford(web.getUrl())) return;
        web.evaluateJavascript(script + ";window.__ssCart.start(" + job.toString().replace("\u2028", " ").replace("\u2029", " ") + ");", null);
    }

    private void onPoll(String raw) {
        if (web == null || finished) return;
        try {
            Object v = new JSONTokener(raw).nextValue();
            if (!(v instanceof String) || ((String) v).isEmpty()) { if (++quiet > 45) askPerson("This page isn’t answering."); return; }
            quiet = 0;
            JSONObject s = new JSONObject((String) v);
            String st = s.optString("state");
            if ("run".equals(st)) say(("fill".equals(mode) ? "Adding " : "Looking up ") + Math.max(1, s.optInt("i")) + " of " + s.optInt("n") + ": " + s.optString("note"));
            else if ("blocked".equals(st)) askPerson("Hannaford isn’t letting the app in. If it’s asking you something, answer up here and tap Try again.");
            else if ("failed".equals(st)) askPerson(s.optString("note").isEmpty() ? "That didn’t go through." : s.optString("note"));
            else if ("done".equals(st)) {
                finished = true;
                result = s.optJSONObject("out"); if (result == null) result = new JSONObject();
                if ("find".equals(mode)) { done(); return; }
                int in = result.optJSONArray("added") == null ? 0 : result.optJSONArray("added").length(), want = job.optJSONArray("lines").length();
                String where = result.optString("store");
                say(in + " of " + want + " are in your cart" + (where.isEmpty() ? "" : " at " + where) + ". Pick pickup or delivery and a time, check the total, and place the order up here yourself.");
                ((View) main.getParent()).setVisibility(View.VISIBLE);
                side.setVisibility(View.GONE); main.setEnabled(true); main.setText("Back to Shelf & Stock"); main.setOnClickListener(x -> done());
                if (hannaford(cartUrl)) web.loadUrl(cartUrl);
            }
        } catch (Exception ignored) { }
    }
    private void askPerson(String why) {
        started = false; quiet = 0; say(why);
        ((View) main.getParent()).setVisibility(View.VISIBLE);
        side.setVisibility(View.VISIBLE); side.setText("Use my browser"); side.setOnClickListener(v -> { refused = true; done(); });
        main.setVisibility(View.VISIBLE); main.setEnabled(true); main.setText("Try again");
        main.setOnClickListener(v -> { main.setEnabled(false); say("Trying again…"); started = true; web.reload(); }); // runs once the page is back
    }

    // ---- one thing at a time, on any store's page ----
    private void showStep() {
        JSONArray lines = job.optJSONArray("lines");
        if (step >= lines.length()) {
            atCart = true;
            say(added.length() + " of " + lines.length() + " added. Open the store’s cart, check it, pick a time, and place the order yourself.");
            side.setVisibility(View.GONE); main.setText("Back to Shelf & Stock"); main.setOnClickListener(v -> done());
            if (cartUrl.startsWith("https://")) web.loadUrl(cartUrl);
            return;
        }
        final JSONObject l = lines.optJSONObject(step);
        say((step + 1) + " of " + lines.length() + ": " + l.optString("name") + " × " + l.optString("qty") + "\nAdd it up here, then tap Added.");
        side.setText("Skip"); side.setOnClickListener(v -> { skipped.put(l.optString("k")); next(); });
        main.setText("✓ Added, next"); main.setOnClickListener(v -> { added.put(l.optString("k")); next(); });
    }
    private void next() {
        step++; showStep();
        if (atCart) return;
        String u = job.optJSONArray("lines").optJSONObject(step).optString("url");
        if (u.startsWith("https://")) web.loadUrl(u);
    }

    private void done() {
        try {
            if ("walk".equals(mode)) { result.put("added", added); result.put("skipped", skipped); }
            result.put("refused", refused); result.put("finished", finished || atCart); result.put("mode", mode);
        } catch (Exception ignored) { }
        setResult(RESULT_OK, new Intent().putExtra(EXTRA_RESULT, result.toString()));
        finish();
    }

    @Override protected void onResume() { super.onResume(); handler.removeCallbacks(poll); handler.post(poll); }
    @Override protected void onPause() { handler.removeCallbacks(poll); super.onPause(); }
    @Override protected void onDestroy() { handler.removeCallbacksAndMessages(null); if (web != null) { web.destroy(); web = null; } super.onDestroy(); }
    @Override @SuppressWarnings("deprecation")
    public void onBackPressed() { if (web != null && web.canGoBack() && !(started && !finished)) web.goBack(); else done(); }
}
