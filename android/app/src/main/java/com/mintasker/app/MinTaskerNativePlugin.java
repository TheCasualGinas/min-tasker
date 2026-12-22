package com.mintasker.app;

import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import androidx.core.content.FileProvider;
import androidx.documentfile.provider.DocumentFile;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import org.json.JSONArray;
import org.json.JSONObject;

@CapacitorPlugin(name = "MinTaskerNative")
public class MinTaskerNativePlugin extends Plugin {

    private static final String PREFS_NAME = "mintasker_native_prefs";
    private static final String KEY_MODE = "vault_mode"; // "saf" or "internal"
    private static final String KEY_TREE_URI = "vault_tree_uri";
    private static final String KEY_SUBFOLDER = "vault_subfolder";
    private static final String KEY_DISPLAY_NAME = "vault_display_name";

    private static final String LATEST_MANIFEST_URL =
        "https://github.com/TheCasualGinas/min-tasker/releases/latest/download/latest-android.json";

    private static final long POLL_INTERVAL_MS = 3000L;

    private final ExecutorService ioExecutor = Executors.newSingleThreadExecutor();
    private final ExecutorService netExecutor = Executors.newSingleThreadExecutor();
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final AtomicBoolean isDownloadingUpdate = new AtomicBoolean(false);

    private final Map<String, String> listFileMap = new HashMap<>();
    private volatile long lastSelfWriteTime = 0L;
    private volatile String lastSyncedSignature = "";
    private volatile String lastFolderFingerprint = "";

    private volatile String pendingUpdateVersion = null;
    private volatile String pendingUpdateUrl = null;
    private volatile String pendingInstallApkPath = null;
    private volatile String pendingCreateFolderName = null;

    private boolean isForeground = false;

    private final Runnable pollRunnable = new Runnable() {
        @Override
        public void run() {
            if (!isForeground) return;
            ioExecutor.execute(() -> checkAndSyncFromDisk(false));
            mainHandler.postDelayed(this, POLL_INTERVAL_MS);
        }
    };

    private static MinTaskerNativePlugin activeInstance = null;
    private static volatile String pendingQuickAction = null;

    public static void dispatchHardwareBack() {
        MinTaskerNativePlugin inst = activeInstance;
        if (inst != null) {
            inst.notifyListeners("hardwareBack", new JSObject());
        }
    }

    public static void dispatchQuickAction(String action) {
        if (action == null || action.isEmpty()) return;
        pendingQuickAction = action;
        MinTaskerNativePlugin inst = activeInstance;
        if (inst != null) {
            JSObject payload = new JSObject();
            payload.put("action", action);
            inst.notifyListeners("quickAction", payload);
        }
    }

    @Override
    public void load() {
        activeInstance = this;
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        activeInstance = this;
        isForeground = true;

        // If user just returned from granting "Install unknown apps" permission, resume APK install
        if (pendingInstallApkPath != null) {
            File pendingApk = new File(pendingInstallApkPath);
            if (pendingApk.exists() && canInstallPackages()) {
                pendingInstallApkPath = null;
                launchApkInstaller(pendingApk);
            }
        }

        // Immediately sync any Syncthing changes that arrived while in background
        ioExecutor.execute(() -> checkAndSyncFromDisk(false));
        mainHandler.removeCallbacks(pollRunnable);
        mainHandler.postDelayed(pollRunnable, POLL_INTERVAL_MS);
    }

    @Override
    protected void handleOnPause() {
        super.handleOnPause();
        isForeground = false;
        mainHandler.removeCallbacks(pollRunnable);
    }

    @Override
    protected void handleOnDestroy() {
        super.handleOnDestroy();
        isForeground = false;
        mainHandler.removeCallbacks(pollRunnable);
        if (activeInstance == this) {
            activeInstance = null;
        }
        ioExecutor.shutdownNow();
        netExecutor.shutdownNow();
    }

    // ==================== VAULT CONFIGURATION ====================

    private SharedPreferences getPrefs() {
        return getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    private String getVaultMode() {
        return getPrefs().getString(KEY_MODE, "");
    }

    private File getInternalVaultDir() {
        File dir = new File(getContext().getFilesDir(), "Min-Tasker Data");
        if (!dir.exists()) {
            dir.mkdirs();
        }
        return dir;
    }

    private DocumentFile resolveSafVaultDir() {
        String uriStr = getPrefs().getString(KEY_TREE_URI, null);
        if (uriStr == null || uriStr.isEmpty()) return null;
        try {
            Uri treeUri = Uri.parse(uriStr);
            DocumentFile root = DocumentFile.fromTreeUri(getContext(), treeUri);
            if (root == null || !root.exists() || !root.isDirectory()) return null;
            String subFolder = getPrefs().getString(KEY_SUBFOLDER, "");
            if (subFolder != null && !subFolder.isEmpty()) {
                DocumentFile existing = root.findFile(subFolder);
                if (existing != null && existing.isDirectory()) {
                    return existing;
                }
                DocumentFile created = root.createDirectory(subFolder);
                return created != null ? created : root;
            }
            return root;
        } catch (Exception e) {
            return null;
        }
    }

    private String getCurrentDisplayName() {
        String mode = getVaultMode();
        if ("internal".equals(mode)) {
            return "Min-Tasker Data (Device)";
        }
        if ("saf".equals(mode)) {
            DocumentFile dir = resolveSafVaultDir();
            if (dir != null) {
                String name = dir.getName();
                if (name != null && !name.isEmpty()) return name;
            }
            return getPrefs().getString(KEY_DISPLAY_NAME, "Synced Folder");
        }
        return "";
    }

    private boolean isVaultConfigured() {
        String mode = getVaultMode();
        if ("internal".equals(mode)) return true;
        if ("saf".equals(mode)) {
            return resolveSafVaultDir() != null;
        }
        return false;
    }

    @PluginMethod
    public void getDataDir(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("dataDir", isVaultConfigured() ? getCurrentDisplayName() : "");
        call.resolve(ret);
    }

    @PluginMethod
    public void getDataDirStatus(PluginCall call) {
        boolean configured = isVaultConfigured();
        JSObject ret = new JSObject();
        ret.put("configured", configured);
        ret.put("dataDir", configured ? getCurrentDisplayName() : null);
        call.resolve(ret);
    }

    @PluginMethod
    public void useInternalStorage(PluginCall call) {
        getInternalVaultDir();
        getPrefs()
            .edit()
            .putString(KEY_MODE, "internal")
            .remove(KEY_TREE_URI)
            .remove(KEY_SUBFOLDER)
            .putString(KEY_DISPLAY_NAME, "Min-Tasker Data (Device)")
            .apply();
        listFileMap.clear();
        lastSyncedSignature = "";
        lastFolderFingerprint = "";
        JSObject ret = new JSObject();
        ret.put("dataDir", "Min-Tasker Data (Device)");
        call.resolve(ret);
    }

    @PluginMethod
    public void chooseDataDir(PluginCall call) {
        pendingCreateFolderName = null;
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        intent.addFlags(
            Intent.FLAG_GRANT_READ_URI_PERMISSION |
                Intent.FLAG_GRANT_WRITE_URI_PERMISSION |
                Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION |
                Intent.FLAG_GRANT_PREFIX_URI_PERMISSION
        );
        startActivityForResult(call, intent, "handlePickDirectoryResult");
    }

    @PluginMethod
    public void createDataDir(PluginCall call) {
        String folderName = call.getString("folderName", "Min-Tasker Data");
        pendingCreateFolderName = sanitizeFileName(folderName);
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        intent.addFlags(
            Intent.FLAG_GRANT_READ_URI_PERMISSION |
                Intent.FLAG_GRANT_WRITE_URI_PERMISSION |
                Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION |
                Intent.FLAG_GRANT_PREFIX_URI_PERMISSION
        );
        startActivityForResult(call, intent, "handlePickDirectoryResult");
    }

    @ActivityCallback
    private void handlePickDirectoryResult(PluginCall call, ActivityResult result) {
        JSObject ret = new JSObject();
        if (call == null) return;

        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
            pendingCreateFolderName = null;
            ret.put("dataDir", (String) null);
            call.resolve(ret);
            return;
        }

        Uri treeUri = result.getData().getData();
        if (treeUri == null) {
            pendingCreateFolderName = null;
            ret.put("dataDir", (String) null);
            call.resolve(ret);
            return;
        }

        try {
            int takeFlags =
                Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION;
            getContext().getContentResolver().takePersistableUriPermission(treeUri, takeFlags);
        } catch (Exception ignored) {}

        String subFolder = pendingCreateFolderName;
        pendingCreateFolderName = null;

        String displayName = "Synced Folder";
        DocumentFile root = DocumentFile.fromTreeUri(getContext(), treeUri);
        if (root != null) {
            if (subFolder != null && !subFolder.isEmpty()) {
                DocumentFile existing = root.findFile(subFolder);
                if (existing == null || !existing.isDirectory()) {
                    existing = root.createDirectory(subFolder);
                }
                if (existing != null && existing.getName() != null) {
                    displayName = existing.getName();
                } else {
                    displayName = subFolder;
                }
            } else if (root.getName() != null) {
                displayName = root.getName();
            }
        }

        SharedPreferences.Editor editor = getPrefs()
            .edit()
            .putString(KEY_MODE, "saf")
            .putString(KEY_TREE_URI, treeUri.toString())
            .putString(KEY_DISPLAY_NAME, displayName);
        if (subFolder != null && !subFolder.isEmpty()) {
            editor.putString(KEY_SUBFOLDER, subFolder);
        } else {
            editor.remove(KEY_SUBFOLDER);
        }
        editor.apply();

        listFileMap.clear();
        lastSyncedSignature = "";
        lastFolderFingerprint = "";

        ret.put("dataDir", displayName);
        call.resolve(ret);
    }

    // ==================== SYNCTHING-COMPATIBLE FOLDER SYNC ====================

    private static String sanitizeFileName(String name) {
        String s = name == null ? "list" : name;
        s = s.replaceAll("[<>:\"/\\\\|?*\\x00-\\x1F]", "");
        s = s.replaceAll("\\s+", " ").trim();
        s = s.replaceAll("\\.+$", "");
        return s.isEmpty() ? "list" : s;
    }

    private static boolean isIgnoredSyncFile(String fileName) {
        if (fileName == null) return true;
        String lower = fileName.toLowerCase(Locale.ROOT);
        if (!lower.endsWith(".json")) return true;
        if ("tasks.json".equals(lower) || "_order.json".equals(lower)) return true;
        if (fileName.startsWith(".")) return true;
        if (lower.contains(".sync-conflict-") || lower.contains(".tmp")) return true;
        return false;
    }

    private static String sanitizeAttachmentFileName(String name) {
        String s = name == null ? "" : name;
        int slash = Math.max(s.lastIndexOf('/'), s.lastIndexOf('\\'));
        if (slash >= 0) s = s.substring(slash + 1);
        s = s.replaceAll("[^a-zA-Z0-9._-]", "_").replaceAll("^\\.+", "");
        return s.isEmpty() ? ("att-" + System.currentTimeMillis() + ".bin") : s;
    }

    private static String guessMimeTypeFromFileName(String fileName) {
        if (fileName == null) return "application/octet-stream";
        String lower = fileName.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".webp")) return "image/webp";
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".gif")) return "image/gif";
        if (lower.endsWith(".webm")) return "audio/webm";
        if (lower.endsWith(".ogg")) return "audio/ogg";
        if (lower.endsWith(".m4a") || lower.endsWith(".mp4")) return "audio/mp4";
        if (lower.endsWith(".mp3")) return "audio/mpeg";
        if (lower.endsWith(".wav")) return "audio/wav";
        return "application/octet-stream";
    }

    private static JSONArray normalizeAttachmentsForSync(JSONArray raw) {
        JSONArray out = new JSONArray();
        if (raw == null) return out;
        for (int i = 0; i < raw.length(); i++) {
            JSONObject a = raw.optJSONObject(i);
            if (a == null) continue;
            String type = a.optString("type", "");
            if (!"link".equals(type) && !"image".equals(type) && !"audio".equals(type)) continue;
            try {
                JSONObject att = new JSONObject();
                String id = a.optString("id", "");
                if (id.isEmpty()) id = "att-" + System.currentTimeMillis() + "-" + i;
                att.put("id", id);
                att.put("type", type);
                att.put("name", a.optString("name", "link".equals(type) ? a.optString("url", "Link") : "Attachment"));
                String createdAt = a.optString("createdAt", "");
                att.put("createdAt", createdAt.isEmpty() ? String.valueOf(System.currentTimeMillis()) : createdAt);
                String url = a.optString("url", "");
                if (!url.isEmpty()) att.put("url", url);
                String fileName = a.optString("fileName", "");
                if (!fileName.isEmpty()) att.put("fileName", fileName);
                String mimeType = a.optString("mimeType", "");
                if (!mimeType.isEmpty()) att.put("mimeType", mimeType);
                if (a.has("durationSec") && !a.isNull("durationSec")) {
                    double dur = a.optDouble("durationSec", -1);
                    if (!Double.isNaN(dur) && !Double.isInfinite(dur) && dur >= 0) {
                        att.put("durationSec", dur);
                    }
                }
                String dataUrl = a.optString("dataUrl", "");
                if (!dataUrl.isEmpty()) att.put("dataUrl", dataUrl);
                out.put(att);
            } catch (Exception ignored) {}
        }
        return out;
    }

    private static JSONObject normalizeTaskForSync(JSONObject t, String listId, int index) {
        JSONObject out = new JSONObject();
        try {
            String id = t != null && t.has("id") && !t.isNull("id") ? t.optString("id", "") : "";
            if (id.isEmpty()) {
                id = "task-" + listId + "-" + index + "-" + System.currentTimeMillis();
            }
            boolean isDivider = t != null && "divider".equals(t.optString("type", ""));
            String rawTitle = t != null ? t.optString("title", "") : "";
            String normTitle = isDivider ? ("---".equals(rawTitle.trim()) ? "" : rawTitle) : rawTitle;
            out.put("id", id);
            out.put("title", normTitle);
            out.put("completed", !isDivider && t != null && t.optBoolean("completed", false));
            out.put("listId", listId);
            out.put("notes", isDivider ? "" : (t != null ? t.optString("notes", "") : ""));

            JSONArray normSubs = new JSONArray();
            if (!isDivider) {
                JSONArray rawSubs = t != null ? t.optJSONArray("subtasks") : null;
                if (rawSubs != null) {
                    for (int i = 0; i < rawSubs.length(); i++) {
                        JSONObject sub = rawSubs.optJSONObject(i);
                        if (sub != null) {
                            normSubs.put(normalizeTaskForSync(sub, listId, i));
                        }
                    }
                }
            }
            out.put("subtasks", normSubs);
            String createdAt = t != null ? t.optString("createdAt", "") : "";
            out.put("createdAt", createdAt.isEmpty() ? String.valueOf(System.currentTimeMillis()) : createdAt);

            if (isDivider) {
                out.put("type", "divider");
            }
            if (!isDivider && t != null) {
                if (t.optBoolean("pinned", false)) {
                    out.put("pinned", true);
                    String pinnedAt = t.optString("pinnedAt", "");
                    if (!pinnedAt.isEmpty()) out.put("pinnedAt", pinnedAt);
                }
                JSONArray normAtt = normalizeAttachmentsForSync(t.optJSONArray("attachments"));
                if (normAtt.length() > 0) {
                    out.put("attachments", normAtt);
                }
            }
            if (t != null) {
                String originListId = t.optString("originListId", "");
                if (!originListId.isEmpty()) out.put("originListId", originListId);
                String originListName = t.optString("originListName", "");
                if (!originListName.isEmpty()) out.put("originListName", originListName);
                JSONArray originPath = t.optJSONArray("originPath");
                if (originPath != null && originPath.length() > 0) {
                    out.put("originPath", originPath);
                }
            }
        } catch (Exception ignored) {}
        return out;
    }

    private String readStreamUtf8(InputStream is) throws IOException {
        try (InputStream in = new BufferedInputStream(is); ByteArrayOutputStream baos = new ByteArrayOutputStream()) {
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) != -1) {
                baos.write(buf, 0, n);
            }
            return baos.toString(StandardCharsets.UTF_8.name());
        }
    }

    private String readSafFile(DocumentFile file) {
        if (file == null || !file.exists() || !file.isFile()) return null;
        try {
            InputStream is = getContext().getContentResolver().openInputStream(file.getUri());
            if (is == null) return null;
            return readStreamUtf8(is);
        } catch (Exception e) {
            return null;
        }
    }

    private boolean writeSafFileIfChanged(DocumentFile dir, String fileName, String content) {
        try {
            ContentResolver cr = getContext().getContentResolver();
            DocumentFile existing = dir.findFile(fileName);
            if (existing != null && existing.isFile()) {
                String current = readSafFile(existing);
                if (content.equals(current)) return false;
            } else {
                // Using application/octet-stream prevents Android OEM providers from appending duplicate .json
                existing = dir.createFile("application/octet-stream", fileName);
                if (existing == null) return false;
            }

            OutputStream os;
            try {
                os = cr.openOutputStream(existing.getUri(), "wt");
            } catch (Exception e) {
                os = cr.openOutputStream(existing.getUri(), "w");
            }
            if (os == null) return false;
            try (OutputStream out = os) {
                out.write(content.getBytes(StandardCharsets.UTF_8));
                out.flush();
            }
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private String readInternalFile(File file) {
        if (file == null || !file.exists() || !file.isFile()) return null;
        try (FileInputStream fis = new FileInputStream(file)) {
            return readStreamUtf8(fis);
        } catch (Exception e) {
            return null;
        }
    }

    private boolean writeInternalFileIfChanged(File file, String content) {
        try {
            if (file.exists()) {
                String existing = readInternalFile(file);
                if (content.equals(existing)) return false;
            }
            File tmp = new File(file.getParentFile(), file.getName() + ".tmp");
            try (FileOutputStream fos = new FileOutputStream(tmp)) {
                fos.write(content.getBytes(StandardCharsets.UTF_8));
                fos.flush();
            }
            if (!tmp.renameTo(file)) {
                try (FileOutputStream fos = new FileOutputStream(file)) {
                    fos.write(content.getBytes(StandardCharsets.UTF_8));
                    fos.flush();
                }
                tmp.delete();
            }
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private static class LoadedListEntry {
        JSONObject listObj;
        List<JSONObject> tasks;
        String fileName;
        String listId;
    }

    private String computeFolderFingerprint() {
        String mode = getVaultMode();
        List<String> entries = new ArrayList<>();
        if ("internal".equals(mode)) {
            File dir = getInternalVaultDir();
            File[] files = dir.listFiles();
            if (files == null) return "";
            for (File f : files) {
                String name = f.getName();
                String lower = name.toLowerCase(Locale.ROOT);
                if (!lower.endsWith(".json") || name.startsWith(".") || lower.contains(".tmp") || lower.contains(".sync-conflict-")) {
                    continue;
                }
                entries.add(name + ":" + f.lastModified() + ":" + f.length());
            }
        } else if ("saf".equals(mode)) {
            DocumentFile dir = resolveSafVaultDir();
            if (dir == null) return "";
            DocumentFile[] files = dir.listFiles();
            if (files == null) return "";
            for (DocumentFile f : files) {
                String name = f.getName();
                if (name == null) continue;
                String lower = name.toLowerCase(Locale.ROOT);
                if (!lower.endsWith(".json") || name.startsWith(".") || lower.contains(".tmp") || lower.contains(".sync-conflict-")) {
                    continue;
                }
                entries.add(name + ":" + f.lastModified() + ":" + f.length());
            }
        }
        Collections.sort(entries);
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < entries.size(); i++) {
            if (i > 0) sb.append('|');
            sb.append(entries.get(i));
        }
        return sb.toString();
    }

    private synchronized String loadVaultDataJson() {
        String mode = getVaultMode();
        if (mode.isEmpty()) return null;

        try {
            Map<String, String> fileContents = new HashMap<>();
            String orderRaw = null;

            if ("internal".equals(mode)) {
                File dir = getInternalVaultDir();
                File[] files = dir.listFiles();
                if (files == null || files.length == 0) return null;
                for (File f : files) {
                    if (!f.isFile()) continue;
                    String name = f.getName();
                    if ("_order.json".equalsIgnoreCase(name)) {
                        orderRaw = readInternalFile(f);
                    } else if (!isIgnoredSyncFile(name)) {
                        String txt = readInternalFile(f);
                        if (txt != null) fileContents.put(name, txt);
                    }
                }
            } else if ("saf".equals(mode)) {
                DocumentFile dir = resolveSafVaultDir();
                if (dir == null) return null;
                DocumentFile[] files = dir.listFiles();
                if (files == null || files.length == 0) return null;
                for (DocumentFile f : files) {
                    if (!f.isFile()) continue;
                    String name = f.getName();
                    if (name == null) continue;
                    if ("_order.json".equalsIgnoreCase(name)) {
                        orderRaw = readSafFile(f);
                    } else if (!isIgnoredSyncFile(name)) {
                        String txt = readSafFile(f);
                        if (txt != null) fileContents.put(name, txt);
                    }
                }
            } else {
                return null;
            }

            if (fileContents.isEmpty()) return null;

            // Parse optional _order.json
            Map<String, Integer> orderIndexMap = new HashMap<>();
            if (orderRaw != null) {
                try {
                    JSONObject orderObj = new JSONObject(orderRaw);
                    JSONArray orderArr = orderObj.optJSONArray("listOrder");
                    if (orderArr != null) {
                        for (int i = 0; i < orderArr.length(); i++) {
                            orderIndexMap.put(orderArr.optString(i), i);
                        }
                    }
                } catch (Exception ignored) {}
            }

            listFileMap.clear();
            List<LoadedListEntry> loadedEntries = new ArrayList<>();

            for (Map.Entry<String, String> entry : fileContents.entrySet()) {
                String fileName = entry.getKey();
                try {
                    JSONObject parsed = new JSONObject(entry.getValue());
                    String baseName = fileName.replaceAll("(?i)\\.json$", "");
                    String listId = parsed.optString("id", "").trim();
                    if (listId.isEmpty()) listId = "list-" + baseName;
                    String listName = parsed.optString("name", "").trim();
                    if (listName.isEmpty()) listName = baseName;
                    String description = parsed.optString("description", "");

                    JSONObject listObj = new JSONObject();
                    listObj.put("id", listId);
                    listObj.put("name", listName);
                    listObj.put("description", description);
                    JSONArray listAtt = normalizeAttachmentsForSync(parsed.optJSONArray("attachments"));
                    if (listAtt.length() > 0) {
                        listObj.put("attachments", listAtt);
                    }

                    List<JSONObject> normalizedTasks = new ArrayList<>();
                    JSONArray rawTasks = parsed.optJSONArray("tasks");
                    if (rawTasks != null) {
                        for (int i = 0; i < rawTasks.length(); i++) {
                            JSONObject t = rawTasks.optJSONObject(i);
                            if (t != null) {
                                normalizedTasks.add(normalizeTaskForSync(t, listId, i));
                            }
                        }
                    }

                    listFileMap.put(listId, fileName);
                    LoadedListEntry item = new LoadedListEntry();
                    item.listObj = listObj;
                    item.tasks = normalizedTasks;
                    item.fileName = fileName;
                    item.listId = listId;
                    loadedEntries.add(item);
                } catch (Exception ignored) {}
            }

            if (loadedEntries.isEmpty()) return null;

            Collections.sort(loadedEntries, new Comparator<LoadedListEntry>() {
                @Override
                public int compare(LoadedListEntry a, LoadedListEntry b) {
                    int idxA = orderIndexMap.containsKey(a.listId) ? orderIndexMap.get(a.listId) : Integer.MAX_VALUE;
                    int idxB = orderIndexMap.containsKey(b.listId) ? orderIndexMap.get(b.listId) : Integer.MAX_VALUE;
                    if (idxA != idxB) return Integer.compare(idxA, idxB);
                    return a.fileName.compareToIgnoreCase(b.fileName);
                }
            });

            JSONArray listsArr = new JSONArray();
            JSONArray tasksArr = new JSONArray();
            for (LoadedListEntry e : loadedEntries) {
                listsArr.put(e.listObj);
                for (JSONObject t : e.tasks) {
                    tasksArr.put(t);
                }
            }

            JSONObject result = new JSONObject();
            result.put("lists", listsArr);
            result.put("tasks", tasksArr);
            String json = result.toString();
            lastSyncedSignature = json;
            lastFolderFingerprint = computeFolderFingerprint();
            return json;
        } catch (Exception e) {
            return null;
        }
    }

    private synchronized boolean saveVaultDataJson(String dataJson) {
        String mode = getVaultMode();
        if (mode.isEmpty() || dataJson == null) return false;

        try {
            JSONObject data = new JSONObject(dataJson);
            JSONArray listsArr = data.optJSONArray("lists");
            JSONArray tasksArr = data.optJSONArray("tasks");
            if (listsArr == null) listsArr = new JSONArray();
            if (tasksArr == null) tasksArr = new JSONArray();

            lastSelfWriteTime = System.currentTimeMillis();

            Set<String> activeListIds = new HashSet<>();
            Set<String> usedFileNames = new HashSet<>();

            for (int i = 0; i < listsArr.length(); i++) {
                JSONObject list = listsArr.optJSONObject(i);
                if (list == null) continue;
                String id = list.optString("id", "");
                if (!id.isEmpty()) {
                    activeListIds.add(id);
                    String mapped = listFileMap.get(id);
                    if (mapped != null) usedFileNames.add(mapped.toLowerCase(Locale.ROOT));
                }
            }

            File internalDir = "internal".equals(mode) ? getInternalVaultDir() : null;
            DocumentFile safDir = "saf".equals(mode) ? resolveSafVaultDir() : null;
            if (internalDir == null && safDir == null) return false;

            JSONArray orderIds = new JSONArray();

            for (int i = 0; i < listsArr.length(); i++) {
                JSONObject list = listsArr.optJSONObject(i);
                if (list == null) continue;
                String listId = list.optString("id", "");
                String listName = list.optString("name", "List");
                String description = list.optString("description", "");
                if (listId.isEmpty()) continue;

                orderIds.put(listId);

                String fileName = listFileMap.get(listId);
                if (fileName == null) {
                    String base = sanitizeFileName(listName);
                    String candidate = base + ".json";
                    boolean existsConflict = usedFileNames.contains(candidate.toLowerCase(Locale.ROOT));
                    if (!existsConflict) {
                        if (internalDir != null) {
                            existsConflict = new File(internalDir, candidate).exists();
                        } else if (safDir != null) {
                            existsConflict = safDir.findFile(candidate) != null;
                        }
                    }
                    if (existsConflict) {
                        String cleanId = listId.replaceAll("[^a-zA-Z0-9]", "");
                        String suffix = cleanId.length() >= 5 ? cleanId.substring(cleanId.length() - 5) : String.valueOf(System.currentTimeMillis());
                        candidate = base + "-" + suffix + ".json";
                    }
                    fileName = candidate;
                    listFileMap.put(listId, fileName);
                    usedFileNames.add(fileName.toLowerCase(Locale.ROOT));
                }

                JSONArray listTasks = new JSONArray();
                for (int tIdx = 0; tIdx < tasksArr.length(); tIdx++) {
                    JSONObject task = tasksArr.optJSONObject(tIdx);
                    if (task != null && listId.equals(task.optString("listId", ""))) {
                        listTasks.put(task);
                    }
                }

                JSONObject payload = new JSONObject();
                payload.put("id", listId);
                payload.put("name", listName);
                payload.put("description", description);
                JSONArray listAtt = normalizeAttachmentsForSync(list.optJSONArray("attachments"));
                if (listAtt.length() > 0) {
                    payload.put("attachments", listAtt);
                }
                payload.put("tasks", listTasks);
                String formatted = payload.toString(2);

                if (internalDir != null) {
                    writeInternalFileIfChanged(new File(internalDir, fileName), formatted);
                } else if (safDir != null) {
                    writeSafFileIfChanged(safDir, fileName, formatted);
                }
            }

            // Delete files belonging to lists deleted in-app
            List<String> toRemove = new ArrayList<>();
            for (Map.Entry<String, String> entry : listFileMap.entrySet()) {
                if (!activeListIds.contains(entry.getKey())) {
                    String mappedFile = entry.getValue();
                    if (internalDir != null) {
                        File f = new File(internalDir, mappedFile);
                        if (f.exists()) f.delete();
                    } else if (safDir != null) {
                        DocumentFile f = safDir.findFile(mappedFile);
                        if (f != null && f.exists()) f.delete();
                    }
                    toRemove.add(entry.getKey());
                }
            }
            for (String k : toRemove) {
                listFileMap.remove(k);
            }

            // Write _order.json
            JSONObject orderPayload = new JSONObject();
            orderPayload.put("listOrder", orderIds);
            String orderJson = orderPayload.toString(2);
            if (internalDir != null) {
                writeInternalFileIfChanged(new File(internalDir, "_order.json"), orderJson);
            } else if (safDir != null) {
                writeSafFileIfChanged(safDir, "_order.json", orderJson);
            }

            JSONObject sigObj = new JSONObject();
            sigObj.put("lists", listsArr);
            sigObj.put("tasks", tasksArr);
            lastSyncedSignature = sigObj.toString();
            lastFolderFingerprint = computeFolderFingerprint();
            lastSelfWriteTime = System.currentTimeMillis();
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private void checkAndSyncFromDisk(boolean force) {
        if (!force && (System.currentTimeMillis() - lastSelfWriteTime) < 1500L) return;
        if (!isVaultConfigured()) return;

        String fp = computeFolderFingerprint();
        if (!force && fp.equals(lastFolderFingerprint)) return;

        lastFolderFingerprint = fp;
        String prevSig = lastSyncedSignature;
        String freshJson = loadVaultDataJson();
        if (freshJson != null && !freshJson.equals(prevSig)) {
            JSObject payload = new JSObject();
            payload.put("dataJson", freshJson);
            notifyListeners("syncDataUpdated", payload);
        }
    }

    @PluginMethod
    public void loadLocalData(PluginCall call) {
        ioExecutor.execute(() -> {
            String json = loadVaultDataJson();
            JSObject ret = new JSObject();
            ret.put("hasData", json != null);
            if (json != null) {
                ret.put("dataJson", json);
            }
            call.resolve(ret);
        });
    }

    @PluginMethod
    public void saveLocalData(PluginCall call) {
        String dataJson = call.getString("dataJson", null);
        ioExecutor.execute(() -> {
            boolean ok = saveVaultDataJson(dataJson);
            JSObject ret = new JSObject();
            ret.put("ok", ok);
            call.resolve(ret);
        });
    }

    // ==================== SYNCTHING-COMPATIBLE ATTACHMENTS (_attachments/) ====================

    private File resolveInternalAttachmentsDir(boolean create) {
        File dir = new File(getInternalVaultDir(), "_attachments");
        if (create && !dir.exists()) {
            dir.mkdirs();
        }
        return dir;
    }

    private DocumentFile resolveSafAttachmentsDir(boolean create) {
        DocumentFile vault = resolveSafVaultDir();
        if (vault == null) return null;
        DocumentFile existing = vault.findFile("_attachments");
        if (existing != null && existing.isDirectory()) return existing;
        if (create) {
            return vault.createDirectory("_attachments");
        }
        return null;
    }

    private byte[] readStreamBytes(InputStream is) throws IOException {
        try (InputStream in = new BufferedInputStream(is); ByteArrayOutputStream baos = new ByteArrayOutputStream()) {
            byte[] buf = new byte[16384];
            int n;
            while ((n = in.read(buf)) != -1) {
                baos.write(buf, 0, n);
            }
            return baos.toByteArray();
        }
    }

    @PluginMethod
    public void saveAttachment(PluginCall call) {
        String rawName = call.getString("fileName", "");
        String base64 = call.getString("base64", "");
        if (rawName == null || rawName.isEmpty() || base64 == null || base64.isEmpty()) {
            JSObject ret = new JSObject();
            ret.put("ok", false);
            call.resolve(ret);
            return;
        }
        String safeName = sanitizeAttachmentFileName(rawName);
        ioExecutor.execute(() -> {
            boolean ok = false;
            try {
                byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
                String mode = getVaultMode();
                if ("internal".equals(mode)) {
                    File attDir = resolveInternalAttachmentsDir(true);
                    File target = new File(attDir, safeName);
                    File tmp = new File(attDir, safeName + ".tmp");
                    try (FileOutputStream fos = new FileOutputStream(tmp)) {
                        fos.write(bytes);
                        fos.flush();
                    }
                    if (!tmp.renameTo(target)) {
                        try (FileOutputStream fos = new FileOutputStream(target)) {
                            fos.write(bytes);
                            fos.flush();
                        }
                        tmp.delete();
                    }
                    ok = true;
                } else if ("saf".equals(mode)) {
                    DocumentFile attDir = resolveSafAttachmentsDir(true);
                    if (attDir != null) {
                        DocumentFile existing = attDir.findFile(safeName);
                        if (existing == null || !existing.isFile()) {
                            // application/octet-stream prevents OEM SAF providers from mangling extensions
                            existing = attDir.createFile("application/octet-stream", safeName);
                        }
                        if (existing != null) {
                            ContentResolver cr = getContext().getContentResolver();
                            OutputStream os;
                            try {
                                os = cr.openOutputStream(existing.getUri(), "wt");
                            } catch (Exception e) {
                                os = cr.openOutputStream(existing.getUri(), "w");
                            }
                            if (os != null) {
                                try (OutputStream out = os) {
                                    out.write(bytes);
                                    out.flush();
                                }
                                ok = true;
                            }
                        }
                    }
                }
            } catch (Exception ignored) {}
            JSObject ret = new JSObject();
            ret.put("ok", ok);
            call.resolve(ret);
        });
    }

    @PluginMethod
    public void readAttachment(PluginCall call) {
        String rawName = call.getString("fileName", "");
        if (rawName == null || rawName.isEmpty()) {
            JSObject ret = new JSObject();
            ret.put("found", false);
            call.resolve(ret);
            return;
        }
        String safeName = sanitizeAttachmentFileName(rawName);
        ioExecutor.execute(() -> {
            JSObject ret = new JSObject();
            try {
                byte[] bytes = null;
                String mode = getVaultMode();
                if ("internal".equals(mode)) {
                    File attDir = resolveInternalAttachmentsDir(false);
                    File target = new File(attDir, safeName);
                    if (target.exists() && target.isFile()) {
                        try (FileInputStream fis = new FileInputStream(target)) {
                            bytes = readStreamBytes(fis);
                        }
                    }
                } else if ("saf".equals(mode)) {
                    DocumentFile attDir = resolveSafAttachmentsDir(false);
                    if (attDir != null) {
                        DocumentFile target = attDir.findFile(safeName);
                        if (target != null && target.exists() && target.isFile()) {
                            InputStream is = getContext().getContentResolver().openInputStream(target.getUri());
                            if (is != null) {
                                bytes = readStreamBytes(is);
                            }
                        }
                    }
                }
                if (bytes != null) {
                    ret.put("found", true);
                    ret.put("base64", Base64.encodeToString(bytes, Base64.NO_WRAP));
                    ret.put("mimeType", guessMimeTypeFromFileName(safeName));
                    call.resolve(ret);
                    return;
                }
            } catch (Exception ignored) {}
            ret.put("found", false);
            call.resolve(ret);
        });
    }

    @PluginMethod
    public void deleteAttachment(PluginCall call) {
        String rawName = call.getString("fileName", "");
        if (rawName == null || rawName.isEmpty()) {
            JSObject ret = new JSObject();
            ret.put("ok", false);
            call.resolve(ret);
            return;
        }
        String safeName = sanitizeAttachmentFileName(rawName);
        ioExecutor.execute(() -> {
            boolean ok = false;
            try {
                String mode = getVaultMode();
                if ("internal".equals(mode)) {
                    File target = new File(resolveInternalAttachmentsDir(false), safeName);
                    if (target.exists()) target.delete();
                    ok = true;
                } else if ("saf".equals(mode)) {
                    DocumentFile attDir = resolveSafAttachmentsDir(false);
                    if (attDir != null) {
                        DocumentFile target = attDir.findFile(safeName);
                        if (target != null && target.exists()) target.delete();
                        ok = true;
                    }
                }
            } catch (Exception ignored) {}
            JSObject ret = new JSObject();
            ret.put("ok", ok);
            call.resolve(ret);
        });
    }

    @PluginMethod
    public void downloadAttachment(PluginCall call) {
        String rawFileName = call.getString("fileName", "");
        String rawSuggested = call.getString("suggestedName", "");
        String mimeArg = call.getString("mimeType", "");
        String dataUrl = call.getString("dataUrl", "");

        ioExecutor.execute(() -> {
            JSObject ret = new JSObject();
            try {
                byte[] bytes = null;
                if (rawFileName != null && !rawFileName.isEmpty()) {
                    String safeName = sanitizeAttachmentFileName(rawFileName);
                    String mode = getVaultMode();
                    if ("internal".equals(mode)) {
                        File target = new File(resolveInternalAttachmentsDir(false), safeName);
                        if (target.exists() && target.isFile()) {
                            try (FileInputStream fis = new FileInputStream(target)) {
                                bytes = readStreamBytes(fis);
                            }
                        }
                    } else if ("saf".equals(mode)) {
                        DocumentFile attDir = resolveSafAttachmentsDir(false);
                        if (attDir != null) {
                            DocumentFile target = attDir.findFile(safeName);
                            if (target != null && target.exists() && target.isFile()) {
                                InputStream is = getContext().getContentResolver().openInputStream(target.getUri());
                                if (is != null) bytes = readStreamBytes(is);
                            }
                        }
                    }
                }
                if (bytes == null && dataUrl != null && dataUrl.contains(",")) {
                    String b64 = dataUrl.substring(dataUrl.indexOf(',') + 1);
                    bytes = Base64.decode(b64, Base64.DEFAULT);
                }
                if (bytes == null || bytes.length == 0) {
                    ret.put("ok", false);
                    call.resolve(ret);
                    return;
                }

                String displayName = sanitizeAttachmentFileName(
                    (rawSuggested != null && !rawSuggested.isEmpty())
                        ? rawSuggested
                        : (rawFileName != null && !rawFileName.isEmpty() ? rawFileName : ("download-" + System.currentTimeMillis() + ".bin"))
                );
                String mimeType = (mimeArg != null && !mimeArg.isEmpty()) ? mimeArg : guessMimeTypeFromFileName(displayName);

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.Downloads.DISPLAY_NAME, displayName);
                    values.put(MediaStore.Downloads.MIME_TYPE, mimeType);
                    values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                    values.put(MediaStore.Downloads.IS_PENDING, 1);

                    ContentResolver cr = getContext().getContentResolver();
                    Uri uri = cr.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                    if (uri != null) {
                        try (OutputStream os = cr.openOutputStream(uri)) {
                            if (os != null) {
                                os.write(bytes);
                                os.flush();
                            }
                        }
                        values.clear();
                        values.put(MediaStore.Downloads.IS_PENDING, 0);
                        cr.update(uri, values, null, null);
                        ret.put("ok", true);
                        ret.put("savedName", displayName);
                        call.resolve(ret);
                        return;
                    }
                } else {
                    File dlDir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                    if (dlDir == null || (!dlDir.exists() && !dlDir.mkdirs())) {
                        dlDir = getContext().getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                    }
                    if (dlDir != null) {
                        if (!dlDir.exists()) dlDir.mkdirs();
                        File outFile = new File(dlDir, displayName);
                        try (FileOutputStream fos = new FileOutputStream(outFile)) {
                            fos.write(bytes);
                            fos.flush();
                        }
                        ret.put("ok", true);
                        ret.put("savedName", outFile.getName());
                        call.resolve(ret);
                        return;
                    }
                }
            } catch (Exception ignored) {}
            ret.put("ok", false);
            call.resolve(ret);
        });
    }

    @PluginMethod
    public void openExternalUrl(PluginCall call) {
        String url = call.getString("url", "");
        if (url == null) url = "";
        final String trimmed = url.trim();
        if (!trimmed.startsWith("http://") && !trimmed.startsWith("https://")) {
            JSObject ret = new JSObject();
            ret.put("ok", false);
            call.resolve(ret);
            return;
        }
        mainHandler.post(() -> {
            boolean ok = false;
            try {
                Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(trimmed));
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(intent);
                ok = true;
            } catch (Exception ignored) {}
            JSObject ret = new JSObject();
            ret.put("ok", ok);
            call.resolve(ret);
        });
    }

    // ==================== APP VERSION & IN-APP APK AUTO-UPDATE ====================

    private String getInstalledVersionName() {
        try {
            PackageInfo info = getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0);
            if (info != null && info.versionName != null) {
                return info.versionName;
            }
        } catch (Exception ignored) {}
        return "1.0.27";
    }

    private static int compareVersions(String remote, String current) {
        if (remote == null || current == null) return 0;
        String[] rParts = remote.replaceAll("^v", "").split("\\.");
        String[] cParts = current.replaceAll("^v", "").split("\\.");
        int len = Math.max(rParts.length, cParts.length);
        for (int i = 0; i < len; i++) {
            int r = 0;
            int c = 0;
            try {
                if (i < rParts.length) r = Integer.parseInt(rParts[i].replaceAll("[^0-9]", ""));
            } catch (Exception ignored) {}
            try {
                if (i < cParts.length) c = Integer.parseInt(cParts[i].replaceAll("[^0-9]", ""));
            } catch (Exception ignored) {}
            if (r != c) return Integer.compare(r, c);
        }
        return 0;
    }

    private HttpURLConnection openWithRedirects(String urlStr) throws IOException {
        String current = urlStr;
        for (int i = 0; i < 6; i++) {
            HttpURLConnection conn = (HttpURLConnection) new URL(current).openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(30000);
            conn.setRequestProperty("User-Agent", "MinTasker-Android/" + getInstalledVersionName());
            int code = conn.getResponseCode();
            if (code == HttpURLConnection.HTTP_MOVED_TEMP ||
                code == HttpURLConnection.HTTP_MOVED_PERM ||
                code == HttpURLConnection.HTTP_SEE_OTHER ||
                code == 307 || code == 308) {
                String location = conn.getHeaderField("Location");
                conn.disconnect();
                if (location == null || location.isEmpty()) {
                    throw new IOException("Redirect without Location header");
                }
                current = new URL(new URL(current), location).toString();
                continue;
            }
            return conn;
        }
        throw new IOException("Too many redirects");
    }

    private void emitUpdateStatus(String status, String version, Integer percent, String message) {
        JSObject payload = new JSObject();
        payload.put("status", status);
        if (version != null) payload.put("version", version);
        if (percent != null) payload.put("percent", percent.intValue());
        if (message != null) payload.put("message", message);
        notifyListeners("updateStatus", payload);
    }

    private JSONObject fetchRemoteManifest() throws Exception {
        HttpURLConnection conn = openWithRedirects(LATEST_MANIFEST_URL);
        try {
            int code = conn.getResponseCode();
            if (code < 200 || code >= 300) {
                throw new IOException("HTTP " + code);
            }
            String body = readStreamUtf8(conn.getInputStream());
            return new JSONObject(body);
        } finally {
            conn.disconnect();
        }
    }

    @PluginMethod
    public void getAppVersion(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("version", getInstalledVersionName());
        call.resolve(ret);
    }

    @PluginMethod
    public void checkForUpdates(PluginCall call) {
        if (isDownloadingUpdate.get()) {
            JSObject ret = new JSObject();
            ret.put("status", "downloading");
            ret.put("version", pendingUpdateVersion != null ? pendingUpdateVersion : "");
            call.resolve(ret);
            return;
        }

        emitUpdateStatus("checking", null, null, null);
        netExecutor.execute(() -> {
            String currentVer = getInstalledVersionName();
            try {
                JSONObject manifest = fetchRemoteManifest();
                String remoteVer = manifest.optString("version", "").trim();
                String downloadUrl = manifest.optString("downloadUrl", "").trim();

                if (!remoteVer.isEmpty() && !downloadUrl.isEmpty() && compareVersions(remoteVer, currentVer) > 0) {
                    pendingUpdateVersion = remoteVer;
                    pendingUpdateUrl = downloadUrl;
                    emitUpdateStatus("available", remoteVer, null, null);
                    JSObject ret = new JSObject();
                    ret.put("status", "available");
                    ret.put("version", remoteVer);
                    call.resolve(ret);
                } else {
                    emitUpdateStatus("not-available", currentVer, null, null);
                    JSObject ret = new JSObject();
                    ret.put("status", "not-available");
                    ret.put("version", currentVer);
                    call.resolve(ret);
                }
            } catch (Exception e) {
                emitUpdateStatus("error", currentVer, null, e.getMessage());
                JSObject ret = new JSObject();
                ret.put("status", "error");
                ret.put("message", e.getMessage());
                call.resolve(ret);
            }
        });
    }

    @PluginMethod
    public void downloadAndInstallUpdate(PluginCall call) {
        if (!isDownloadingUpdate.compareAndSet(false, true)) {
            JSObject ret = new JSObject();
            ret.put("status", "downloading");
            call.resolve(ret);
            return;
        }

        netExecutor.execute(() -> {
            try {
                if (pendingUpdateUrl == null || pendingUpdateVersion == null) {
                    JSONObject manifest = fetchRemoteManifest();
                    String remoteVer = manifest.optString("version", "").trim();
                    String downloadUrl = manifest.optString("downloadUrl", "").trim();
                    if (remoteVer.isEmpty() || downloadUrl.isEmpty() ||
                        compareVersions(remoteVer, getInstalledVersionName()) <= 0) {
                        isDownloadingUpdate.set(false);
                        emitUpdateStatus("not-available", getInstalledVersionName(), null, null);
                        JSObject ret = new JSObject();
                        ret.put("status", "not-available");
                        call.resolve(ret);
                        return;
                    }
                    pendingUpdateVersion = remoteVer;
                    pendingUpdateUrl = downloadUrl;
                }

                String targetVer = pendingUpdateVersion;
                String targetUrl = pendingUpdateUrl;

                File updateDir = new File(getContext().getCacheDir(), "updates");
                if (!updateDir.exists()) updateDir.mkdirs();
                File apkFile = new File(updateDir, "Min-Tasker-" + sanitizeFileName(targetVer) + ".apk");

                if (!apkFile.exists() || apkFile.length() < 100_000) {
                    emitUpdateStatus("downloading", targetVer, 0, null);
                    File partFile = new File(updateDir, apkFile.getName() + ".part");
                    if (partFile.exists()) partFile.delete();

                    HttpURLConnection conn = openWithRedirects(targetUrl);
                    try {
                        int code = conn.getResponseCode();
                        if (code < 200 || code >= 300) {
                            throw new IOException("Download HTTP " + code);
                        }
                        long total = conn.getContentLengthLong();
                        long downloaded = 0;
                        int lastPercent = -1;

                        try (InputStream is = new BufferedInputStream(conn.getInputStream());
                             FileOutputStream fos = new FileOutputStream(partFile)) {
                            byte[] buffer = new byte[16384];
                            int read;
                            while ((read = is.read(buffer)) != -1) {
                                fos.write(buffer, 0, read);
                                downloaded += read;
                                if (total > 0) {
                                    int pct = (int) Math.min(100, (downloaded * 100L) / total);
                                    if (pct != lastPercent && (pct - lastPercent >= 2 || pct == 100)) {
                                        lastPercent = pct;
                                        emitUpdateStatus("downloading", targetVer, pct, null);
                                    }
                                }
                            }
                            fos.flush();
                        }
                    } finally {
                        conn.disconnect();
                    }

                    if (apkFile.exists()) apkFile.delete();
                    if (!partFile.renameTo(apkFile)) {
                        throw new IOException("Could not finalize downloaded APK");
                    }
                }

                isDownloadingUpdate.set(false);
                emitUpdateStatus("downloaded", targetVer, 100, null);

                mainHandler.post(() -> {
                    if (!canInstallPackages()) {
                        pendingInstallApkPath = apkFile.getAbsolutePath();
                        emitUpdateStatus("permission-required", targetVer, 100, "Allow installing updates");
                        requestInstallPermission();
                    } else {
                        launchApkInstaller(apkFile);
                    }
                });

                JSObject ret = new JSObject();
                ret.put("status", "downloaded");
                ret.put("version", targetVer);
                call.resolve(ret);
            } catch (Exception e) {
                isDownloadingUpdate.set(false);
                emitUpdateStatus("error", pendingUpdateVersion, null, e.getMessage());
                JSObject ret = new JSObject();
                ret.put("status", "error");
                ret.put("message", e.getMessage());
                call.resolve(ret);
            }
        });
    }

    private boolean canInstallPackages() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            return getContext().getPackageManager().canRequestPackageInstalls();
        }
        return true;
    }

    private void requestInstallPermission() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            try {
                Intent intent = new Intent(
                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + getContext().getPackageName())
                );
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(intent);
            } catch (Exception ignored) {}
        }
    }

    private void launchApkInstaller(File apkFile) {
        try {
            Context ctx = getContext();
            Uri apkUri = FileProvider.getUriForFile(
                ctx,
                ctx.getPackageName() + ".fileprovider",
                apkFile
            );
            Intent installIntent = new Intent(Intent.ACTION_VIEW);
            installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
            installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(installIntent);
        } catch (Exception e) {
            emitUpdateStatus("error", pendingUpdateVersion, null, e.getMessage());
        }
    }

    @PluginMethod
    public void copyToClipboard(PluginCall call) {
        String text = call.getString("text", "");
        mainHandler.post(() -> {
            try {
                ClipboardManager cm =
                    (ClipboardManager) getContext().getSystemService(Context.CLIPBOARD_SERVICE);
                if (cm != null) {
                    cm.setPrimaryClip(ClipData.newPlainText("Min Tasker", text));
                }
            } catch (Exception ignored) {}
            call.resolve();
        });
    }

    @PluginMethod
    public void consumePendingQuickAction(PluginCall call) {
        String action = pendingQuickAction;
        pendingQuickAction = null;
        JSObject ret = new JSObject();
        ret.put("action", action);
        call.resolve(ret);
    }

    @PluginMethod
    public void updateWidgetState(PluginCall call) {
        String listName = call.getString("listName", "Min Tasker");
        String tasksJson = call.getString("tasksJson", "[]");
        getPrefs()
            .edit()
            .putString(TasksWidgetProvider.KEY_WIDGET_LIST_NAME, listName)
            .putString(TasksWidgetProvider.KEY_WIDGET_TASKS_JSON, tasksJson)
            .apply();
        TasksWidgetProvider.refreshAllWidgets(getContext());
        QuickActionsWidgetProvider.refreshAllWidgets(getContext());
        call.resolve();
    }

    @PluginMethod
    public void minimizeApp(PluginCall call) {
        mainHandler.post(() -> {
            Activity activity = getActivity();
            if (activity != null) {
                activity.moveTaskToBack(true);
            }
            call.resolve();
        });
    }
}
