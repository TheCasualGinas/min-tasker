import { Capacitor, registerPlugin, PluginListenerHandle } from '@capacitor/core';
import { Task, TaskList } from '../types';

interface MinTaskerNativePlugin {
  getDataDir(): Promise<{ dataDir: string }>;
  getDataDirStatus(): Promise<{ configured: boolean; dataDir: string | null }>;
  chooseDataDir(): Promise<{ dataDir: string | null }>;
  createDataDir(options: { folderName: string }): Promise<{ dataDir: string | null }>;
  useInternalStorage(): Promise<{ dataDir: string }>;
  loadLocalData(): Promise<{ hasData: boolean; dataJson?: string }>;
  saveLocalData(options: { dataJson: string }): Promise<{ ok: boolean }>;
  saveAttachment(options: { fileName: string; base64: string }): Promise<{ ok: boolean }>;
  readAttachment(options: { fileName: string }): Promise<{ found: boolean; base64?: string; mimeType?: string }>;
  deleteAttachment(options: { fileName: string }): Promise<{ ok: boolean }>;
  downloadAttachment(options: {
    fileName?: string;
    suggestedName: string;
    mimeType?: string;
    dataUrl?: string;
  }): Promise<{ ok: boolean; savedName?: string }>;
  openExternalUrl(options: { url: string }): Promise<{ ok: boolean }>;
  getAppVersion(): Promise<{ version: string }>;
  checkForUpdates(): Promise<{ status: string; version?: string; message?: string }>;
  downloadAndInstallUpdate(): Promise<{ status: string; version?: string; message?: string }>;
  copyToClipboard(options: { text: string }): Promise<void>;
  consumePendingQuickAction(): Promise<{ action?: string | null }>;
  updateWidgetState(options: { listName: string; tasksJson: string }): Promise<void>;
  minimizeApp(): Promise<void>;
  addListener(
    eventName: 'syncDataUpdated',
    listenerFunc: (payload: { dataJson: string }) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'updateStatus',
    listenerFunc: (payload: { status: string; version?: string; percent?: number; message?: string }) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'hardwareBack',
    listenerFunc: () => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'quickAction',
    listenerFunc: (payload: { action?: string }) => void
  ): Promise<PluginListenerHandle>;
}

const MinTaskerNative = registerPlugin<MinTaskerNativePlugin>('MinTaskerNative');

/**
 * On native Android (Capacitor APK), installs a unified `window.electronAPI` bridge
 * backed by `MinTaskerNativePlugin` so Vault folder sync (<ListName>.json + _order.json)
 * and GitHub Releases APK auto-update work identically to Windows and Linux.
 */
export function initNativeBridge(): void {
  if (typeof window === 'undefined') return;
  if (window.electronAPI?.isElectron) return;
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') return;

  window.electronAPI = {
    platform: 'android',
    isElectron: false,
    isAndroid: true,

    getDataDir: async () => {
      const res = await MinTaskerNative.getDataDir();
      return res?.dataDir || '';
    },

    getDataDirStatus: async () => {
      const res = await MinTaskerNative.getDataDirStatus();
      return {
        configured: Boolean(res?.configured),
        dataDir: res?.dataDir || null,
      };
    },

    chooseDataDir: async () => {
      const res = await MinTaskerNative.chooseDataDir();
      return res?.dataDir || null;
    },

    createDataDir: async (folderName?: string) => {
      const res = await MinTaskerNative.createDataDir({
        folderName: folderName || 'Min-Tasker Data',
      });
      return res?.dataDir || null;
    },

    useInternalStorage: async () => {
      const res = await MinTaskerNative.useInternalStorage();
      return res?.dataDir || null;
    },

    openDataDir: async () => false,

    loadLocalData: async () => {
      try {
        const res = await MinTaskerNative.loadLocalData();
        if (!res?.hasData || !res.dataJson) return null;
        const parsed = JSON.parse(res.dataJson);
        return {
          lists: Array.isArray(parsed.lists) ? (parsed.lists as TaskList[]) : [],
          tasks: Array.isArray(parsed.tasks) ? (parsed.tasks as Task[]) : [],
        };
      } catch (err) {
        console.error('Android loadLocalData error:', err);
        return null;
      }
    },

    saveLocalData: async (data) => {
      try {
        const res = await MinTaskerNative.saveLocalData({
          dataJson: JSON.stringify(data),
        });
        return Boolean(res?.ok);
      } catch (err) {
        console.error('Android saveLocalData error:', err);
        return false;
      }
    },

    saveAttachment: async (fileName: string, base64: string) => {
      try {
        const res = await MinTaskerNative.saveAttachment({ fileName, base64 });
        return Boolean(res?.ok);
      } catch (err) {
        console.error('Android saveAttachment error:', err);
        return false;
      }
    },

    readAttachment: async (fileName: string) => {
      try {
        const res = await MinTaskerNative.readAttachment({ fileName });
        if (!res?.found || !res.base64) return null;
        return {
          base64: res.base64,
          mimeType: res.mimeType || 'application/octet-stream',
        };
      } catch (err) {
        console.error('Android readAttachment error:', err);
        return null;
      }
    },

    deleteAttachment: async (fileName: string) => {
      try {
        const res = await MinTaskerNative.deleteAttachment({ fileName });
        return Boolean(res?.ok);
      } catch (err) {
        console.error('Android deleteAttachment error:', err);
        return false;
      }
    },

    downloadAttachment: async (options) => {
      try {
        const res = await MinTaskerNative.downloadAttachment(options);
        return { ok: Boolean(res?.ok), savedName: res?.savedName };
      } catch (err) {
        console.error('Android downloadAttachment error:', err);
        return { ok: false };
      }
    },

    openExternalUrl: async (url: string) => {
      try {
        const res = await MinTaskerNative.openExternalUrl({ url });
        return Boolean(res?.ok);
      } catch (err) {
        console.error('Android openExternalUrl error:', err);
        return false;
      }
    },

    onSyncDataUpdated: (callback) => {
      let handle: PluginListenerHandle | null = null;
      let removed = false;
      MinTaskerNative.addListener('syncDataUpdated', (payload) => {
        if (removed || !payload?.dataJson) return;
        try {
          const parsed = JSON.parse(payload.dataJson);
          callback({
            lists: Array.isArray(parsed.lists) ? parsed.lists : [],
            tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
          });
        } catch (err) {
          console.error('Android syncDataUpdated parse error:', err);
        }
      }).then((h) => {
        if (removed) {
          h.remove();
        } else {
          handle = h;
        }
      });

      return () => {
        removed = true;
        handle?.remove();
      };
    },

    getAppVersion: async () => {
      try {
        const res = await MinTaskerNative.getAppVersion();
        return res?.version || '1.0.24';
      } catch {
        return '1.0.24';
      }
    },

    checkForUpdates: async () => {
      try {
        return await MinTaskerNative.checkForUpdates();
      } catch (err: any) {
        return { status: 'error', message: err?.message || 'Update check failed' };
      }
    },

    quitAndInstallUpdate: async () => {
      try {
        const res = await MinTaskerNative.downloadAndInstallUpdate();
        return res?.status !== 'error';
      } catch {
        return false;
      }
    },

    downloadAndInstallUpdate: async () => {
      try {
        return await MinTaskerNative.downloadAndInstallUpdate();
      } catch (err: any) {
        return { status: 'error', message: err?.message || 'Update download failed' };
      }
    },

    onUpdateStatus: (callback) => {
      let handle: PluginListenerHandle | null = null;
      let removed = false;
      MinTaskerNative.addListener('updateStatus', (payload) => {
        if (!removed) callback(payload);
      }).then((h) => {
        if (removed) h.remove();
        else handle = h;
      });

      return () => {
        removed = true;
        handle?.remove();
      };
    },

    onHardwareBack: (callback) => {
      let handle: PluginListenerHandle | null = null;
      let removed = false;
      MinTaskerNative.addListener('hardwareBack', () => {
        if (!removed) callback();
      }).then((h) => {
        if (removed) h.remove();
        else handle = h;
      });

      return () => {
        removed = true;
        handle?.remove();
      };
    },

    onQuickAction: (callback) => {
      let handle: PluginListenerHandle | null = null;
      let removed = false;
      MinTaskerNative.addListener('quickAction', (payload) => {
        if (!removed && payload?.action) callback(payload.action);
      }).then((h) => {
        if (removed) h.remove();
        else handle = h;
      });

      return () => {
        removed = true;
        handle?.remove();
      };
    },

    consumePendingQuickAction: async () => {
      try {
        const res = await MinTaskerNative.consumePendingQuickAction();
        return res?.action || null;
      } catch {
        return null;
      }
    },

    updateWidgetState: async (listName: string, taskTitles: string[]) => {
      try {
        await MinTaskerNative.updateWidgetState({
          listName,
          tasksJson: JSON.stringify(taskTitles),
        });
      } catch {}
    },

    copyToClipboard: async (text: string) => {
      try {
        await MinTaskerNative.copyToClipboard({ text });
      } catch {}
    },

    minimizeApp: async () => {
      try {
        await MinTaskerNative.minimizeApp();
      } catch {}
    },
  };
}
