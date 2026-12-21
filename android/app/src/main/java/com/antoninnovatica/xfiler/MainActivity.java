package com.antoninnovatica.xfiler;

import android.graphics.Color;
import android.os.Bundle;
import android.view.View;
import android.webkit.WebView;

import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.BridgeActivity;

/**
 * Xfiler — AntonInnovaticA Labs.
 * Android 15 draws apps edge-to-edge; we pad the WebView by the system bars (status bar,
 * gesture/nav bar, display cutout, keyboard) so nothing sits under them and taps land where they look.
 */
public class MainActivity extends BridgeActivity {
    private static final int INDIGO = Color.parseColor("#102037");

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(XfilerNativePlugin.class);
        super.onCreate(savedInstanceState);

        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        bars.setAppearanceLightStatusBars(false);      // white status-bar icons on indigo
        bars.setAppearanceLightNavigationBars(false);

        WebView wv = getBridge().getWebView();
        wv.getSettings().setTextZoom(100);             // keep layout stable with large system font
        wv.setOverScrollMode(View.OVER_SCROLL_NEVER);
        final View host = (View) wv.getParent();
        host.setBackgroundColor(INDIGO);
        wv.setBackgroundColor(INDIGO);
        ViewCompat.setOnApplyWindowInsetsListener(host, (v, insets) -> {
            Insets sys = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            Insets ime = insets.getInsets(WindowInsetsCompat.Type.ime());
            v.setPadding(sys.left, sys.top, sys.right, Math.max(sys.bottom, ime.bottom));
            return WindowInsetsCompat.CONSUMED;
        });
        ViewCompat.requestApplyInsets(host);
    }
}
