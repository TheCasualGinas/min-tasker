package com.mintasker.app;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.view.View;
import android.widget.RemoteViews;
import org.json.JSONArray;

public class TasksWidgetProvider extends AppWidgetProvider {

    private static final String PREFS_NAME = "mintasker_native_prefs";
    public static final String KEY_WIDGET_LIST_NAME = "widget_list_name";
    public static final String KEY_WIDGET_TASKS_JSON = "widget_tasks_json";

    private static final int[] ROW_IDS = new int[] {
        R.id.widget_row_1,
        R.id.widget_row_2,
        R.id.widget_row_3,
        R.id.widget_row_4,
        R.id.widget_row_5,
        R.id.widget_row_6,
    };

    private static final int[] ROW_TEXT_IDS = new int[] {
        R.id.widget_row_text_1,
        R.id.widget_row_text_2,
        R.id.widget_row_text_3,
        R.id.widget_row_text_4,
        R.id.widget_row_text_5,
        R.id.widget_row_text_6,
    };

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        for (int widgetId : appWidgetIds) {
            updateWidget(context, appWidgetManager, widgetId);
        }
    }

    public static void refreshAllWidgets(Context context) {
        try {
            AppWidgetManager manager = AppWidgetManager.getInstance(context);
            ComponentName cn = new ComponentName(context, TasksWidgetProvider.class);
            int[] ids = manager.getAppWidgetIds(cn);
            if (ids != null && ids.length > 0) {
                for (int id : ids) {
                    updateWidget(context, manager, id);
                }
            }
        } catch (Exception ignored) {}
    }

    private static void updateWidget(Context context, AppWidgetManager manager, int widgetId) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_tasks);
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String listName = prefs.getString(KEY_WIDGET_LIST_NAME, "Min Tasker");
        String tasksJson = prefs.getString(KEY_WIDGET_TASKS_JSON, "[]");

        views.setTextViewText(R.id.widget_list_title, (listName == null || listName.trim().isEmpty()) ? "Min Tasker" : listName);

        JSONArray titles = new JSONArray();
        try {
            titles = new JSONArray(tasksJson);
        } catch (Exception ignored) {}

        int count = Math.min(ROW_IDS.length, titles.length());
        if (count == 0) {
            views.setViewVisibility(R.id.widget_empty_text, View.VISIBLE);
            for (int rowId : ROW_IDS) {
                views.setViewVisibility(rowId, View.GONE);
            }
        } else {
            views.setViewVisibility(R.id.widget_empty_text, View.GONE);
            for (int i = 0; i < ROW_IDS.length; i++) {
                if (i < count) {
                    views.setViewVisibility(ROW_IDS[i], View.VISIBLE);
                    views.setTextViewText(ROW_TEXT_IDS[i], titles.optString(i, ""));
                } else {
                    views.setViewVisibility(ROW_IDS[i], View.GONE);
                }
            }
        }

        // Tapping widget card opens Min Tasker cleanly on active list
        views.setOnClickPendingIntent(
            R.id.widget_tasks_root,
            QuickActionsWidgetProvider.createLaunchIntent(context, null, 2100)
        );
        // Header quick actions: + Task & Note
        views.setOnClickPendingIntent(
            R.id.widget_btn_add_task,
            QuickActionsWidgetProvider.createLaunchIntent(context, QuickActionsWidgetProvider.ACTION_QUICK_ADD_TASK, 2101)
        );
        views.setOnClickPendingIntent(
            R.id.widget_btn_add_note,
            QuickActionsWidgetProvider.createLaunchIntent(context, QuickActionsWidgetProvider.ACTION_QUICK_ADD_NOTE, 2102)
        );

        manager.updateAppWidget(widgetId, views);
    }
}
