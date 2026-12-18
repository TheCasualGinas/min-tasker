package com.mintasker.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.widget.RemoteViews;

public class QuickActionsWidgetProvider extends AppWidgetProvider {

    public static final String ACTION_QUICK_ADD_TASK = "com.mintasker.app.ACTION_QUICK_ADD_TASK";
    public static final String ACTION_QUICK_ADD_NOTE = "com.mintasker.app.ACTION_QUICK_ADD_NOTE";

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        for (int widgetId : appWidgetIds) {
            updateWidget(context, appWidgetManager, widgetId);
        }
    }

    public static void refreshAllWidgets(Context context) {
        try {
            AppWidgetManager manager = AppWidgetManager.getInstance(context);
            ComponentName cn = new ComponentName(context, QuickActionsWidgetProvider.class);
            int[] ids = manager.getAppWidgetIds(cn);
            if (ids != null && ids.length > 0) {
                for (int id : ids) {
                    updateWidget(context, manager, id);
                }
            }
        } catch (Exception ignored) {}
    }

    private static void updateWidget(Context context, AppWidgetManager manager, int widgetId) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_quick_actions);

        views.setOnClickPendingIntent(
            R.id.btn_quick_add_task,
            createLaunchIntent(context, ACTION_QUICK_ADD_TASK, 2001)
        );
        views.setOnClickPendingIntent(
            R.id.btn_quick_add_note,
            createLaunchIntent(context, ACTION_QUICK_ADD_NOTE, 2002)
        );

        manager.updateAppWidget(widgetId, views);
    }

    static PendingIntent createLaunchIntent(Context context, String action, int requestCode) {
        Intent intent = new Intent(context, MainActivity.class);
        if (action != null) {
            intent.setAction(action);
        }
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getActivity(context, requestCode, intent, flags);
    }
}
