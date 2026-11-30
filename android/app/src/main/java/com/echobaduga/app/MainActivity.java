package com.echobaduga.app;

import android.os.Bundle;
import android.view.WindowManager;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // Prevent screenshots, screen recording, and casting
        getWindow().setFlags(
            WindowManager.LayoutParams.FLAG_SECURE,
            WindowManager.LayoutParams.FLAG_SECURE
        );

        // Enable smooth background / lock-screen audio playback without extra gesture friction
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().getSettings().setMediaPlaybackRequiresUserGesture(false);
        }

        // Route Android 3-button / gesture Back navigation through the app's view stack first
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (getBridge() != null && getBridge().getWebView() != null) {
                    getBridge().getWebView().evaluateJavascript(
                        "(function(){ try { return (typeof handleBackNavigation === 'function') ? Boolean(handleBackNavigation()) : false; } catch(e) { return false; } })()",
                        value -> {
                            if ("true".equals(value)) {
                                return;
                            }
                            runOnUiThread(() -> moveTaskToBack(true));
                        }
                    );
                } else {
                    moveTaskToBack(true);
                }
            }
        });
    }
}
