package com.mintasker.app;

import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import androidx.activity.OnBackPressedCallback;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT);
        registerPlugin(MinTaskerNativePlugin.class);
        super.onCreate(savedInstanceState);

        handleQuickActionIntent(getIntent());
        applyPureBlackImmersiveFullscreen();

        // Apply bottom IME / navigation inset padding cleanly so soft keyboard never hides inputs on Android 10-15
        View contentView = findViewById(android.R.id.content);
        if (contentView != null) {
            contentView.setBackgroundColor(Color.BLACK);
            ViewCompat.setOnApplyWindowInsetsListener(contentView, (v, insets) -> {
                Insets imeInsets = insets.getInsets(WindowInsetsCompat.Type.ime());
                Insets navInsets = insets.getInsets(WindowInsetsCompat.Type.navigationBars());
                Insets cutoutInsets = insets.getInsets(WindowInsetsCompat.Type.displayCutout());
                int topInset = cutoutInsets.top;
                int leftInset = Math.max(navInsets.left, cutoutInsets.left);
                int rightInset = Math.max(navInsets.right, cutoutInsets.right);
                int bottomInset = Math.max(imeInsets.bottom, navInsets.bottom);
                v.setPadding(leftInset, topInset, rightInset, bottomInset);
                return WindowInsetsCompat.CONSUMED;
            });
        }

        // Route Android hardware / swipe-back gesture to JS so sheets, drawers, and drill-downs close gracefully
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                MinTaskerNativePlugin.dispatchHardwareBack();
            }
        });
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleQuickActionIntent(intent);
    }

    private void handleQuickActionIntent(Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        if (QuickActionsWidgetProvider.ACTION_QUICK_ADD_TASK.equals(action)) {
            MinTaskerNativePlugin.dispatchQuickAction("add-task");
        } else if (QuickActionsWidgetProvider.ACTION_QUICK_ADD_NOTE.equals(action)) {
            MinTaskerNativePlugin.dispatchQuickAction("add-note");
        }
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            applyPureBlackImmersiveFullscreen();
        }
    }

    @Override
    public void onResume() {
        super.onResume();
        applyPureBlackImmersiveFullscreen();
    }

    private void applyPureBlackImmersiveFullscreen() {
        Window window = getWindow();
        if (window == null) return;

        window.setStatusBarColor(Color.BLACK);
        window.setNavigationBarColor(Color.BLACK);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams lp = window.getAttributes();
            lp.layoutInDisplayCutoutMode =
                WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            window.setAttributes(lp);
        }

        WindowCompat.setDecorFitsSystemWindows(window, false);
        WindowInsetsControllerCompat controller =
            WindowCompat.getInsetsController(window, window.getDecorView());
        if (controller != null) {
            controller.setAppearanceLightStatusBars(false);
            controller.setAppearanceLightNavigationBars(false);
            controller.setSystemBarsBehavior(
                WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            );
            // Hide Android notification/status bar cleanly (swipe down from top edge to peek)
            controller.hide(WindowInsetsCompat.Type.statusBars());
        }
    }
}
