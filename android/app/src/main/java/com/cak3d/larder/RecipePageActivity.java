package com.cak3d.larder;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.WindowInsets;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

import org.json.JSONObject;
import org.json.JSONTokener;

// A recipe site, opened for the person to browse. It gets no bridge to the app: the only thing that comes back is the
// recipe card the page publishes (schema.org), and only when the person taps Save.
public class RecipePageActivity extends Activity {
    static final String EXTRA_URL = "url", EXTRA_CARD = "card";
    private static final String BAR = "#2A180D", INK = "#FBF5EA";
    private static final int MAX = 200000;
    // the first Recipe in the page's own structured data, with only the parts we keep
    private static final String FIND = "(function(){function f(x,d){if(!x||d>6||typeof x!=='object')return null;if(Array.isArray(x)){for(var i=0;i<x.length;i++){var r=f(x[i],d+1);if(r)return r;}return null;}"
        + "var t=[].concat(x['@type']||[]);if(t.indexOf('Recipe')>=0)return x;return f(x['@graph'],d+1)||f(x.mainEntity,d+1)||f(x.mainEntityOfPage,d+1);}"
        + "var s=document.querySelectorAll('script[type=\"application/ld+json\"]');for(var i=0;i<s.length;i++){try{var r=f(JSON.parse(s[i].textContent),0);if(r&&r.name){var o={};"
        + "['name','recipeIngredient','ingredients','recipeInstructions','recipeYield','totalTime','prepTime','cookTime','recipeCategory','recipeCuisine','keywords','image','author'].forEach(function(k){if(r[k]!=null)o[k]=r[k];});"
        + "return JSON.stringify({url:location.href,card:o});}}catch(e){}}return '';})()";

    private WebView web;
    private TextView status;
    private Button save;
    private String found = "";
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable scan = new Runnable() {
        @Override public void run() {
            if (web == null) return;
            web.evaluateJavascript(FIND, RecipePageActivity.this::show);
            handler.postDelayed(this, 1500);
        }
    };

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        String url = getIntent().getStringExtra(EXTRA_URL);
        if (url == null || !url.startsWith("https://")) { finish(); return; }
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
        close.setContentDescription("Close");
        close.setOnClickListener(v -> finish());
        top.addView(close, new LinearLayout.LayoutParams(dp(52), dp(44)));
        status = new TextView(this);
        status.setTextColor(Color.parseColor(INK));
        status.setTextSize(14);
        status.setMaxLines(2);
        status.setPadding(pad, 0, pad, 0);
        status.setText("Open a recipe. Save turns on when I can read it.");
        top.addView(status, new LinearLayout.LayoutParams(0, -2, 1f));
        save = new Button(this);
        save.setAllCaps(false);
        save.setText("Save recipe");
        save.setEnabled(false);
        save.setOnClickListener(v -> { if (!found.isEmpty()) { setResult(RESULT_OK, new Intent().putExtra(EXTRA_CARD, found)); finish(); } });
        top.addView(save);
        root.addView(top);
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                return !"https".equals(req.getUrl().getScheme());
            }
        });
        root.addView(web, new LinearLayout.LayoutParams(-1, 0, 1f));
        setContentView(root);
        web.loadUrl(url);
    }

    private int dp(int v) { return Math.round(v * getResources().getDisplayMetrics().density); }

    // evaluateJavascript hands back a JSON string literal
    private void show(String quoted) {
        if (quoted == null || save == null) return;
        String json = "", name = "";
        try {
            Object o = new JSONTokener(quoted).nextValue();
            if (o instanceof String && ((String) o).length() < MAX) {
                json = (String) o;
                if (!json.isEmpty()) name = new JSONObject(json).getJSONObject("card").optString("name");
            }
        } catch (Exception e) { json = ""; }
        if (json.equals(found)) return;
        found = json;
        save.setEnabled(!json.isEmpty());
        status.setText(json.isEmpty() ? "Open a recipe. Save turns on when I can read it." : name);
    }

    @Override protected void onResume() { super.onResume(); handler.removeCallbacks(scan); handler.post(scan); }
    @Override protected void onPause() { handler.removeCallbacks(scan); super.onPause(); }
    @Override protected void onDestroy() { handler.removeCallbacks(scan); if (web != null) { web.destroy(); web = null; } super.onDestroy(); }
    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() { if (web != null && web.canGoBack()) web.goBack(); else finish(); }
}
